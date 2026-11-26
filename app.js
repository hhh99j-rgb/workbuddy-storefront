export function calculateProfit({ cost, price }) {
  const profit = Number((price - cost).toFixed(2));
  return { profit, margin: price ? Number(((profit / price) * 100).toFixed(1)) : 0 };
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

export function publicProduct(product) {
  const { id, name, category, price, stock, image } = product;
  return { id, name, category, price, stock, image };
}

export function isPublicProduct(product) {
  return product.status === '已上架';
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

export function listingReadiness(product) {
  const checks = [
    ['1688 商品链接', is1688ProductUrl(product.sourceUrl || '')],
    ['商品名称', Boolean(String(product.name || '').trim())],
    ['商品分类', Boolean(String(product.category || '').trim())],
    ['商品图片', /^https:\/\//i.test(String(product.image || '').trim())],
    ['顾客售价', Number(product.price) > 0],
    ['可售库存', Number(product.stock) > 0],
    ['商品规格', Boolean(String(product.specificationName || '').trim())],
    ['净含量', Boolean(String(product.netContent || '').trim())],
    ['运费模板', Boolean(String(product.shippingTemplate || '').trim())],
  ];
  const missing = checks.filter(([, complete]) => !complete).map(([label]) => label);
  return { ready: missing.length === 0, completed: checks.length - missing.length, total: checks.length, missing };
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
    if (!product.image || new URL(product.image).protocol !== 'https:') missing.push('商品图片');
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
    products: products.map((product) => readyIds.has(product.id) ? { ...product, status: '已上架' } : product),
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
const state = { products: hydrateProducts(read('wb-products', baseProducts)), orders: read('wb-orders', baseOrders), procurementTasks: read('wb-procurement-tasks', []), cart: read('wb-cart', []), active: 'home', selected: null, selectedProducts: [], sourceImportPreview: null, sourcingLinks: '', batch: null, productFilter: '全部', shopCategory: '全部', shopSearch: '', orderLookup: null, lastOrderLookup: null };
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
  const preview = state.sourceImportPreview;
  const previewList = (items, label) => items.length ? `<div class="import-list"><b>${label}（${items.length}）</b><ul>${items.slice(0, 5).map((item) => `<li>${esc(item)}</li>`).join('')}${items.length > 5 ? `<li>其余 ${items.length - 5} 条已省略</li>` : ''}</ul></div>` : '';
  return `<section class="page-head compact"><div><p class="eyebrow">经营者后台 · 货源工作台</p><h1>从 1688 选货，批量整理成商品。</h1><p class="lead">先把商品链接放进选品池，再补上顾客看到的信息和售价。供货链接、成本都只留在经营后台。</p></div></section>
    <section class="listing-steps" aria-label="铺货流程"><article class="step active"><span>01</span><b>粘贴货源链接</b><small>每行一个商品</small></article><i></i><article class="step"><span>02</span><b>批量校验去重</b><small>只收商品详情页</small></article><i></i><article class="step"><span>03</span><b>补齐商品与价格</b><small>逐件确认信息</small></article><i></i><article class="step"><span>04</span><b>批量上架</b><small>展示到顾客店铺</small></article></section>
    <section class="find-bar panel"><div><label>想找什么商品？<input id="find-input" placeholder="例如：棉麻收纳袋、宠物饮水瓶"></label><button class="primary" id="find-search">打开 1688 搜索</button></div><span class="source-note">搜索会在新标签页打开；供货价、起批量、库存和售后请到 1688 人工核对。</span></section>
    <section class="bulk-import panel"><div class="import-heading"><div><p class="eyebrow">批量选品</p><h2>粘贴 1688 商品链接</h2><p>从 1688 商品详情页复制链接，一行粘贴一个。重复货源会自动拦下。</p></div><span class="private-mark">仅经营者可见</span></div><label class="bulk-label" for="bulk-source-links">商品链接</label><textarea id="bulk-source-links" rows="7" placeholder="https://detail.1688.com/offer/……&#10;https://detail.1688.com/offer/……">${esc(state.sourcingLinks)}</textarea><div class="import-foot"><span>仅接受 HTTPS 1688 商品详情链接（地址中需包含 /offer/）。搜索页及其他网址不会导入。</span><button class="outline" id="validate-bulk-links">校验链接</button></div><div id="source-import-results">${preview ? `<div class="import-preview"><div class="import-counts"><span><b>${preview.accepted.length}</b> 条可导入</span><span><b>${preview.duplicates.length}</b> 条重复</span><span><b>${preview.invalid.length}</b> 条无效</span></div>${previewList(preview.duplicates, '重复链接')}${previewList(preview.invalid, '未导入链接')}<div class="import-submit"><p>${preview.accepted.length ? '导入后会成为“待完善”草稿；商品信息不会从 1688 自动读取。' : '没有可导入的新链接，请检查地址或换一批链接。'}</p><button class="primary" id="save-bulk-links" ${preview.accepted.length ? '' : 'disabled'}>保存 ${preview.accepted.length} 件待完善商品</button></div></div>` : ''}</div></section>
    <section class="panel note"><b>当前铺货范围</b><p>批量上架会把已补全商品展示在 WorkBuddy 的顾客店铺中，不会代替你发布到抖店、小红书或 1688。真实商品资料导入及外部平台发布，需接入对应平台的官方授权与接口。</p></section>
    <section class="section-heading"><div><p class="eyebrow">找货想法</p><h2>从熟悉的品类开始</h2></div><span class="muted">品类快捷词会带你到 1688 搜索</span></section>
    <section class="source-grid"><article class="source-card"><span class="source-symbol">01</span><h3>日常消耗品</h3><p>适合先了解供货价和常见起批量。</p><a class="outline" target="_blank" rel="noopener" href="${get1688SearchUrl('棉麻收纳袋')}">去 1688 搜收纳袋</a></article><article class="source-card"><span class="source-symbol">02</span><h3>轻便小家居</h3><p>核对尺寸、材质、包装与物流成本。</p><a class="outline" target="_blank" rel="noopener" href="${get1688SearchUrl('桌面收纳盒')}">去 1688 搜收纳盒</a></article><article class="source-card"><span class="source-symbol">03</span><h3>宠物小用品</h3><p>优先确认适用尺寸和售后规则。</p><a class="outline" target="_blank" rel="noopener" href="${get1688SearchUrl('宠物除毛梳')}">去 1688 搜宠物用品</a></article></section>`;
}

function renderProducts() {
  const products = state.productFilter === '全部' ? state.products : state.products.filter((product) => product.status === state.productFilter);
  const rows = products.map((product) => {
    const summary = productProfitSummary(product);
    const listing = listingReadiness(product);
    const sourceLink = is1688Url(product.sourceUrl) ? `<a class="text-btn" href="${esc(product.sourceUrl)}" target="_blank" rel="noopener">打开货源</a>` : '<span class="muted">未关联</span>';
    const profitText = summary.profit === null ? summary.status : `${money(summary.profit)} / ${summary.margin}%`;
    const thumb = product.image ? `<img src="${esc(product.image)}" alt="">` : '<span class="table-image-empty">待补图</span>';
    const statusTone = product.status === '已上架' ? 'green' : product.status === '已下架' ? 'blue' : 'amber';
    const statusAction = product.status === '已上架'
      ? `<button class="unpublish-action" data-action="unpublish" data-id="${esc(product.id)}">下架</button>`
      : product.status === '已下架'
        ? `<button class="text-btn" data-action="republish" data-id="${esc(product.id)}">重新上架</button>`
        : '';
    const procurementTone = product.procurementStatus === '可代发' ? 'green' : product.procurementStatus === '不可自动采购' ? 'rose' : 'amber';
    const procurementStatus = product.procurementDemo ? '演示核验' : product.procurementStatus || '未核验';
    return `<tr><td><input type="checkbox" class="pick" value="${esc(product.id)}" ${state.selectedProducts.includes(product.id) ? 'checked' : ''} ${product.status === '已上架' ? 'disabled aria-label="已上架商品"' : 'aria-label="选择商品"'}></td><td><div class="table-product">${thumb}<div><b>${esc(product.name || '未填写商品名称')}</b><small>${esc(product.category || '待填写分类')}</small></div></div></td><td>${Number(product.cost) > 0 ? money(product.cost) : '待填写'}</td><td><b>${product.price > 0 ? money(product.price) : '待设置'}</b></td><td><span class="profit-small">${profitText}</span></td><td>${product.stock || '待确认'}</td><td><span class="tag ${statusTone}">${esc(product.status)}</span><small class="procurement-state ${procurementTone}">采购：${esc(procurementStatus)}</small><button class="listing-readiness ${listing.ready ? 'ready' : ''}" data-action="listing-check" data-id="${esc(product.id)}">发布资料 ${listing.completed}/${listing.total}</button></td><td>${sourceLink} <button class="text-btn" data-action="edit" data-id="${esc(product.id)}">编辑</button> <button class="text-btn" data-action="procurement-check" data-id="${esc(product.id)}">核验代发</button> ${statusAction}</td></tr>`;
  }).join('');
  const liveProducts = state.products.filter((product) => product.status === '已上架' && product.price > 0);
  const averageMargin = liveProducts.length ? Math.round(liveProducts.reduce((total, product) => total + calculateProfit(product).margin, 0) / liveProducts.length) : 0;
  const eligible = state.products.filter((product) => product.procurementStatus === '可代发' && !product.procurementDemo).length;
  return `<section class="page-head compact"><div><p class="eyebrow">商品管理 · 批量上架</p><h1>先核对利润，再展示给顾客。</h1><p class="lead">选中待完善或已下架商品逐件编辑，资料齐全后上架。供应商链接、进货成本和利润只在后台。</p></div><div class="head-actions"><button class="outline" id="batch-open">批量改价</button><button class="primary" id="publish-selected">批量上架到顾客店铺</button><button class="outline" id="new-product">新增商品</button></div></section><section class="mini-stats">${stat('商品总数', state.products.length, '含待完善商品')}${stat('已上架', liveProducts.length, '顾客正在浏览')}${stat('实际可代发核验', eligible, '演示样例不计入')}</section><section class="table-panel"><div class="table-tools"><input id="product-search" placeholder="搜索商品名称"><div>${['全部','已上架','待完善','已下架'].map((filter) => `<button class="filter ${state.productFilter === filter ? 'active' : ''}" data-product-filter="${filter}">${filter}</button>`).join('')}</div></div><div class="table-tools batch-tools"><label><input type="checkbox" id="select-all-products"> 全选可上架商品</label><span id="selected-count">已选 ${state.selectedProducts.length} 件</span><span>商品链接、供应商与采购成本仅在此经营后台显示</span></div><div class="table-wrap"><table><thead><tr><th></th><th>商品</th><th>成本</th><th>售价</th><th>预计利润</th><th>库存</th><th>状态</th><th>货源与操作</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function showBatchPublish() {
  const selected = state.selectedProducts;
  if (!selected.length) { toast('先勾选要上架的待完善商品'); return; }
  const preview = previewBatchPublish(state.products, selected);
  const blockedRows = preview.blocked.map(({ product, missing }) => `<li><b>${esc(product.name || '未填写商品名称')}</b><span>还需补：${missing.map(esc).join('、')}</span></li>`).join('');
  const relisting = selected.length === 1 && state.products.some((product) => product.id === selected[0] && product.status === '已下架');
  modal(`<div class="modal-title"><div><p class="eyebrow">${relisting ? '重新上架预览' : '批量上架预览'}</p><h2>检查后再展示给顾客</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="publish-summary"><b>${preview.ready.length}</b> 件资料齐全，可上架 <span>·</span> ${preview.blocked.length} 件还需完善</div>${blockedRows ? `<ul class="publish-blocked">${blockedRows}</ul>` : ''}<p class="form-note">这一步只会更新 WorkBuddy 顾客店铺，不会向抖店、小红书或 1688 发布商品。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">再检查一下</button><button class="primary" id="confirm-batch-publish" ${preview.ready.length ? '' : 'disabled'}>确认${relisting ? '重新' : ''}上架 ${preview.ready.length} 件商品</button></div>`);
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

function saveBulkSourceLinks() {
  const accepted = state.sourceImportPreview?.accepted || [];
  if (!accepted.length) return;
  const batchId = Date.now();
  const drafts = accepted.map((sourceUrl, index) => ({
    id: `1688-${batchId}-${index + 1}`,
    name: '', category: '', cost: 0, price: 0, stock: 0, status: '待完善',
    source: '1688 待核对', sourceUrl, image: '', listingConfirmed: false,
  }));
  state.products.unshift(...drafts);
  state.productFilter = '待完善';
  state.selectedProducts = [];
  state.sourceImportPreview = null;
  state.sourcingLinks = '';
  state.active = 'products';
  save();
  render();
  toast(`已保存 ${drafts.length} 件货源链接，请补齐商品资料`);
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
    return `<tr><td><b>${esc(o.id)}</b><small>${esc(o.time)}</small></td><td>${esc(o.buyer)}</td><td>${esc(o.item)}</td><td><b>${money(o.amount)}</b></td><td><span class="tag ${o.status === '待处理' ? 'amber' : o.status === '已发货' ? 'green' : 'blue'}">${esc(o.status)}</span>${o.trackingNo ? `<small>物流：${esc(o.trackingNo)}</small>` : ''}</td><td><button class="outline small" data-order-edit="${esc(o.id)}">更新进度</button> ${action}</td></tr>`;
  }).join('');
  return `<section class="page-head compact"><div><p class="eyebrow">订单队列</p><h1>收到订单后，一步一步处理。</h1><p class="lead">先核验商品，再创建采购准备单。没有正式 1688 授权前，所有采购任务都只在本机保存，不会产生真实订单或付款。</p></div><button class="outline" data-nav="procurement">查看采购订单</button></section><section class="order-guide"><div><span>1</span><b>确认订单</b><p>核对商品与订单</p></div><i></i><div><span>2</span><b>核验货源</b><p>检查 SKU、起批量与资格</p></div><i></i><div><span>3</span><b>创建采购准备单</b><p>等待官方授权后执行</p></div></section><section class="table-panel"><div class="table-tools"><h2>全部订单</h2><span class="muted">本机演示记录</span></div><div class="table-wrap"><table><thead><tr><th>订单</th><th>顾客</th><th>商品</th><th>金额</th><th>进度</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function renderProcurement() {
  const ready = state.products.filter((product) => product.procurementStatus === '可代发' && !product.procurementDemo).length;
  const rows = state.procurementTasks.map((task) => {
    const demo = state.products.find((product) => product.id === task.productId)?.procurementDemo;
    return `<tr><td><b>${esc(task.id)}</b><small>${esc(task.createdAt)}</small></td><td><b>${esc(task.customerOrderId)}</b><small>${esc(task.productName)} × ${task.quantity}</small></td><td>${esc(task.supplierName)}<small>SKU：${esc(task.sourceSku)}</small></td><td><b>${money(task.procurementAmount)}</b><small>顾客实付 ${money(task.customerAmount)}</small></td><td><b class="profit-positive">${money(task.expectedProfit)}</b><small>预估差额</small></td><td><span class="tag amber">${demo ? '演示待连接' : esc(task.status)}</span>${demo ? `<button class="text-btn" data-clear-demo-procurement="${esc(task.id)}">清除演示任务</button>` : ''}</td></tr>`;
  }).join('');
  return `<section class="page-head compact"><div><p class="eyebrow">采购订单中心 · 准备态</p><h1>先看清采购风险，再连接 1688。</h1><p class="lead">这里保存顾客订单与采购准备单的对应关系。当前没有 1688 OAuth 授权，无法创建真实采购订单、读取库存或付款。</p></div><button class="outline" id="procurement-guide">查看接入清单</button></section><section class="mini-stats">${stat('可代发商品', ready, '已通过本机核验')}${stat('采购准备单', state.procurementTasks.length, '尚未提交到 1688')}${stat('1688 授权', '未连接', '需服务端 OAuth')}</section><section class="procurement-notice"><b>安全边界</b><p>采购成本、供应商、SKU 与利润仅经营者可见。顾客端不会显示这些数据；本机不会保存完整收货地址，也不会模拟真实付款。</p></section><section class="table-panel"><div class="table-tools"><h2>采购准备单</h2><span class="muted">仅本机演示</span></div><div class="table-wrap"><table><thead><tr><th>采购任务</th><th>顾客订单</th><th>供应信息</th><th>采购金额</th><th>预估差额</th><th>状态</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty-cell">从订单队列创建第一张采购准备单。</td></tr>'}</tbody></table></div></section>`;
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
function productDetail(id) { const p = publicCatalog().find((item) => item.id === id); if (!p) return; shopLayer(`<button class="shop-close" data-close-shop>关闭</button><div class="detail-grid"><img src="${p.image}" alt="${esc(p.name)}"><div><p class="shop-kicker">${esc(p.category)}</p><h2>${esc(p.name)}</h2><strong class="detail-price">${money(p.price)}</strong><p class="detail-copy">商品信息和售价以本页面展示为准。提交订单后，店主会确认货源与发货安排，你可以查询每一步进度。</p><div class="choice-label">购买数量 <div class="quantity"><button data-qty="-" aria-label="减少数量">−</button><b id="quantity-value">1</b><button data-qty="+" aria-label="增加数量">+</button></div></div><div class="detail-actions"><button class="shop-add" data-detail-add="${p.id}">加入购物车</button><button class="shop-buy" data-detail-buy="${p.id}">立即购买</button></div><p class="detail-note">展示库存为店铺可接单数量，供应商库存需店主另行确认。</p></div></div>`); bindShopLayer(); }
function openCart() { const summary = cartSummary(state.cart); const lines = state.cart.length ? state.cart.map((line) => `<div class="cart-line"><img src="${line.product.image}" alt="${esc(line.product.name)}"><div><b>${esc(line.product.name)}</b><span>${money(line.product.price)} × ${line.quantity}</span><div class="quantity cart-quantity"><button data-cart-qty="-" data-id="${line.product.id}" aria-label="减少数量">−</button><b>${line.quantity}</b><button data-cart-qty="+" data-id="${line.product.id}" aria-label="增加数量">+</button></div></div><button data-remove-cart="${line.product.id}" aria-label="移除商品">移除</button></div>`).join('') : `<div class="empty-cart"><b>购物车还是空的</b><p>去挑一件今天喜欢的小东西吧。</p></div>`; shopLayer(`<button class="shop-close" data-close-shop>关闭</button><p class="shop-kicker">YOUR BAG</p><h2>购物车 · ${summary.count} 件商品</h2><div class="cart-lines">${lines}</div><div class="cart-total"><span>商品合计 <em>运费将在真实商店上线时说明</em></span><b>${money(summary.total)}</b></div>${summary.count ? '<button class="shop-primary full" data-checkout>去结算</button>' : '<button class="shop-primary full" data-close-shop>继续挑选</button>'}`); bindShopLayer(); }
function checkout() { const summary = cartSummary(state.cart); shopLayer(`<button class="shop-close" data-close-shop>关闭</button><p class="shop-kicker">CHECKOUT</p><h2>确认订单与演示付款</h2><p class="checkout-intro">付款尚未接入真实商户通道。本次只模拟支付，不会扣款。地址只在当前页面临时填写，不保存。</p><form id="checkout-form"><label>收货人<input name="buyer" autocomplete="name" required placeholder="请输入姓名"></label><label>手机号码<input name="phone" type="tel" autocomplete="tel" required pattern="[0-9+() -]{7,20}" placeholder="用于查询订单，请正确填写"></label><label>收货地址<textarea name="address" autocomplete="street-address" required placeholder="填写收货地址"></textarea></label><fieldset class="payment-method"><legend>选择演示支付方式</legend><label><input type="radio" name="payment" value="微信支付演示" checked> 微信支付 <small>模拟</small></label><label><input type="radio" name="payment" value="支付宝演示"> 支付宝 <small>模拟</small></label></fieldset><div class="cart-total"><span>订单金额</span><b>${money(summary.total)}</b></div><button class="shop-primary full">模拟支付并提交订单</button></form>`); document.getElementById('checkout-form').onsubmit = (event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); const phoneLast4 = data.phone.replace(/\D/g, '').slice(-4); const order = { id: `WB-${Date.now()}`, buyer: data.buyer, phoneLast4, item: `${summary.count} 件商品`, productLines: state.cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })), amount: summary.total, status: '待处理', paymentStatus: '演示支付已完成（未扣款）', paymentMethod: data.payment, time: '刚刚' }; state.orders.unshift(order); state.lastOrderLookup = order; state.orderLookup = { id: order.id, phone: '' }; state.cart = []; save(); shopLayer(`<div class="success-state"><span>✓</span><p class="shop-kicker">DEMO PAYMENT COMPLETE</p><h2>演示支付完成</h2><p>没有发生真实扣款。订单号：<b>${esc(order.id)}</b></p><p>后续进度可通过订单号和手机号查询。</p><button class="shop-primary" data-view-order>查看订单进度</button></div>`); bindShopLayer(); }; }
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

function render() { const content = ({ home: renderHome, find: renderFind, products: renderProducts, orders: renderOrders, procurement: renderProcurement, store: renderStore })[state.active](); document.getElementById('app').innerHTML = shell(content); bind(); }

function modal(body) { const root = document.getElementById('modal-root'); root.innerHTML = `<div class="modal-backdrop"><section class="modal">${body}</section></div>`; root.querySelector('.modal-backdrop').addEventListener('click', (event) => { if (event.target === event.currentTarget) closeModal(); }); root.querySelectorAll('#close-modal,#close-cancel').forEach((button) => button.addEventListener('click', closeModal)); }
function closeModal() { document.getElementById('modal-root').innerHTML = ''; }
function toast(message) { const el = document.getElementById('toast'); el.textContent = message; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2600); }
function showListingCheck(id) {
  const product = state.products.find((item) => item.id === id);
  if (!product) return;
  const readiness = listingReadiness(product);
  const items = readiness.ready ? '<li><b>发布资料已补齐</b><span>仍需在已授权的目标平台人工确认后再发布。</span></li>' : readiness.missing.map((item) => `<li><b>${esc(item)}</b><span>请在商品编辑页补齐，避免发布时被平台拦截。</span></li>`).join('');
  modal(`<div class="modal-title"><div><p class="eyebrow">发布前检查 · 只读预检</p><h2>${esc(product.name || '未填写商品名称')}</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="listing-check-summary ${readiness.ready ? 'ready' : ''}"><b>${readiness.completed}/${readiness.total}</b><span>${readiness.ready ? '资料齐全，可进入人工发布确认' : `还缺 ${readiness.missing.length} 项发布资料`}</span></div><ul class="publish-blocked listing-check-list">${items}</ul><p class="form-note">“资料齐全”不等于已发布，更不等于已取得 API 授权。本检查不会访问外部平台，也不会提交真实商品。</p><div class="modal-actions"><button class="outline" id="close-cancel">关闭</button><button class="primary" id="edit-listing-profile">去补齐资料</button></div>`);
  document.getElementById('edit-listing-profile').onclick = () => { closeModal(); productEditor(product); };
}
function fulfillmentEditor(id) { const order = state.orders.find((item) => item.id === id); if (!order) return; modal(`<div class="modal-title"><div><p class="eyebrow">更新顾客可见进度</p><h2>${esc(order.id)}</h2></div><button class="icon" id="close-modal">关闭</button></div><p class="modal-intro">${esc(order.item)} · ${esc(order.buyer)} · 当前：${esc(order.status)}</p><form id="fulfillment-form"><label class="wide">订单状态<select name="status"><option ${order.status==='待处理'?'selected':''}>待处理</option><option ${order.status==='采购中'?'selected':''}>采购中</option><option ${order.status==='待发货'?'selected':''}>待发货</option><option ${order.status==='已发货'?'selected':''}>已发货</option></select></label><label class="wide">物流单号（发货后填写）<input name="trackingNo" value="${esc(order.trackingNo || '')}" placeholder="例如 SF123456789"></label><p class="form-note">本次只更新本机演示记录，不会联系物流公司。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">保存订单进度</button></div></form>`); document.getElementById('fulfillment-form').onsubmit = (event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); if (data.status === '已发货' && !data.trackingNo.trim()) { event.currentTarget.trackingNo.setCustomValidity('请填写物流单号，或先将状态设为待发货。'); event.currentTarget.trackingNo.reportValidity(); return; } order.status = data.status; order.trackingNo = data.trackingNo.trim(); save(); closeModal(); render(); toast('订单履约进度已更新'); }; document.getElementById('close-modal').onclick = closeModal; document.getElementById('close-cancel').onclick = closeModal; }
function productEditor(product) {
  const p = product || { id: `p${Date.now()}`, name: '', category: '', cost: 0, price: 0, stock: 0, status: '待完善', source: '手动添加', sourceUrl: '', supplierName: '', sourceSku: '', moq: 1, procurementStatus: '未核验', privacyShipping: false, image: '', specificationName: '', netContent: '', shippingTemplate: '', listingConfirmed: false };
  modal(`<div class="modal-title"><div><p class="eyebrow">${product ? '编辑商品资料' : '新增商品'}</p><h2>${product ? esc(p.name || '完善待上架商品') : '填写商品信息'}</h2></div><button class="icon" id="close-modal">关闭</button></div><form id="product-form"><div class="form-grid"><label>顾客看到的商品名称<input name="name" value="${esc(p.name)}" placeholder="例如：棉麻折叠收纳袋" required></label><label>商品分类<input name="category" value="${esc(p.category)}" placeholder="例如：居家收纳" required></label><label>供货成本<input type="number" step="0.01" min="0" name="cost" value="${p.cost || ''}" placeholder="到 1688 核对后填写" required></label><label>顾客售价<input type="number" step="0.01" min="0" name="price" value="${p.price || ''}" placeholder="按成本和利润目标定价" required></label><label>可售库存<input type="number" min="1" name="stock" value="${p.stock || ''}" placeholder="确认可供数量" required></label><label class="wide">商品图片 HTTPS 链接<input type="url" name="image" value="${esc(p.image || '')}" placeholder="请填已获授权使用的商品图片地址" required></label></div><div class="publish-profile"><div><p class="eyebrow">外部平台发布档案</p><h3>一次补全，避免发布后再跳转补字段</h3><p>根据你刚才的实际报错，先补规格、净含量和运费模板；保存后会显示发布资料完成度。</p></div><div class="form-grid"><label>商品规格<input name="specificationName" value="${esc(p.specificationName || '')}" placeholder="例如：20 斤装 / 米白色"></label><label>净含量<input name="netContent" value="${esc(p.netContent || '')}" placeholder="例如：10kg / 500ml"></label><label class="wide">运费模板名称<input name="shippingTemplate" value="${esc(p.shippingTemplate || '')}" placeholder="例如：全国包邮模板（在目标平台创建后填写）"></label></div><p class="form-note">这是发布前资料清单，不会创建或修改淘宝、抖店、1688、菜鸟的真实运费模板与商品。</p></div><div class="procurement-form"><div><p class="eyebrow">采购资格核验（仅经营者）</p><h3>为自动采购准备货源资料</h3><p>本机只保存核验记录，不会连接 1688、读取商品页或发起付款。</p></div><div class="form-grid"><label class="wide">1688 商品链接<input type="url" name="sourceUrl" value="${esc(p.sourceUrl || '')}" placeholder="https://detail.1688.com/offer/..." ></label><label>供应商名称<input name="supplierName" value="${esc(p.supplierName || '')}" placeholder="人工核验后填写"></label><label>供货 SKU<input name="sourceSku" value="${esc(p.sourceSku || '')}" placeholder="选择具体规格后填写"></label><label>起批量<input type="number" min="1" step="1" name="moq" value="${Number(p.moq) || 1}"></label><label>代发资格<select name="procurementStatus"><option ${p.procurementStatus==='未核验'?'selected':''}>未核验</option><option ${p.procurementStatus==='可代发'?'selected':''}>可代发</option><option ${p.procurementStatus==='不可自动采购'?'selected':''}>不可自动采购</option></select></label></div><label class="listing-confirm"><input type="checkbox" name="privacyShipping" ${p.privacyShipping ? 'checked' : ''}> 已向供应商核验隐私订单/密文面单兼容性</label></div><div class="editor-profit" id="editor-profit"></div><label class="listing-confirm"><input type="checkbox" name="listingConfirmed" ${p.listingConfirmed ? 'checked' : ''}> 我已核对商品名称、图片使用权限、成本、售价和库存</label><p class="form-note">顾客页面不会显示货源链接、供应商、SKU、成本、起批量、采购资格或利润。代发资格不等于 1688 授权已完成；真实采购仍需服务端 OAuth 和你确认付款。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">保存商品资料</button></div></form>`);
  const form = document.getElementById('product-form');
  const show = () => { const v = calculateProfit({ cost: Number(form.cost.value), price: Number(form.price.value) }); document.getElementById('editor-profit').innerHTML = `预计每单赚 <b>${money(v.profit)}</b><span>${v.margin}% 毛利</span>`; };
  form.cost.addEventListener('input', show);
  form.price.addEventListener('input', show);
  show();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (!/^https:\/\//i.test(data.image.trim())) { form.image.setCustomValidity('请输入以 https:// 开头的商品图片地址。'); form.image.reportValidity(); return; }
    form.image.setCustomValidity('');
    if (data.sourceUrl.trim() && !is1688ProductUrl(data.sourceUrl.trim())) { form.sourceUrl.setCustomValidity('请填写有效的 HTTPS 1688 商品详情链接。'); form.sourceUrl.reportValidity(); return; }
    form.sourceUrl.setCustomValidity('');
    const next = { ...p, ...data, name: data.name.trim(), category: data.category.trim(), cost: Number(data.cost), price: Number(data.price), stock: Number(data.stock), image: data.image.trim(), sourceUrl: data.sourceUrl.trim(), specificationName: data.specificationName.trim(), netContent: data.netContent.trim(), shippingTemplate: data.shippingTemplate.trim(), supplierName: data.supplierName.trim(), sourceSku: data.sourceSku.trim(), moq: Math.max(1, Math.trunc(Number(data.moq) || 1)), privacyShipping: form.privacyShipping.checked, procurementDemo: p.procurementDemo && data.supplierName.trim() === '演示供应商（需替换）', listingConfirmed: form.listingConfirmed.checked };
    const index = state.products.findIndex((item) => item.id === p.id);
    if (index === -1) state.products.unshift(next); else state.products[index] = next;
    save(); closeModal(); render(); toast(product ? '商品资料已保存' : '商品已添加到待完善');
  });
  form.image.addEventListener('input', () => form.image.setCustomValidity(''));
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
function showProcurementGuide() {
  modal(`<div class="modal-title"><div><p class="eyebrow">连接前检查</p><h2>正式采购需要 4 项条件</h2></div><button class="icon" id="close-modal">关闭</button></div><ol class="connection-steps"><li><b>1688 开放平台应用</b><span>申请代发/分销买家能力，服务端保管 App Secret。</span></li><li><b>采购账号 OAuth 授权</b><span>授权状态由服务端回调确认，不能在浏览器中手工伪造。</span></li><li><b>商品与 SKU 核验</b><span>确认供应商、价格、库存、起批量、代发与隐私面单能力。</span></li><li><b>支付与风控确认</b><span>先做“创建订单后人工付款”，设置金额、利润和异常拦截，再评估自动付款。</span></li></ol><p class="form-note">在以上条件完成前，本页所有任务均为本机准备数据。</p><div class="modal-actions"><button class="primary" id="close-cancel">我知道了</button></div>`);
}
function bind() {
  document.querySelectorAll('[data-nav]').forEach((button) => button.onclick = () => { state.active = button.dataset.nav; render(); });
  document.querySelectorAll('[data-action="edit"]').forEach((button) => button.onclick = () => productEditor(state.products.find((p) => p.id === button.dataset.id)));
  document.querySelectorAll('[data-action="procurement-check"]').forEach((button) => button.onclick = () => productEditor(state.products.find((p) => p.id === button.dataset.id)));
  document.querySelectorAll('[data-action="listing-check"]').forEach((button) => button.onclick = () => showListingCheck(button.dataset.id));
  document.querySelectorAll('[data-action="unpublish"]').forEach((button) => button.onclick = () => confirmUnpublish(button.dataset.id));
  document.querySelectorAll('[data-action="republish"]').forEach((button) => button.onclick = () => { state.selectedProducts = [button.dataset.id]; showBatchPublish(); });
  document.querySelector('#admin-help')?.addEventListener('click', () => modal(`<div class="modal-title"><div><p class="eyebrow">新手帮助</p><h2>开始经营的顺序</h2></div><button class="icon" id="close-modal">关闭</button></div><p>在“找货”里一次粘贴多条 1688 商品链接。链接保存后，逐件填写商品名称、图片、分类、成本、售价和库存；勾选确认后就能批量展示到顾客店铺。正式发布到外部平台仍需官方授权。</p><div class="modal-actions"><button class="primary" id="close-cancel">我知道了</button></div>`));
  document.querySelector('#new-product')?.addEventListener('click', () => productEditor());
  document.querySelector('#batch-open')?.addEventListener('click', batchEditor);
  document.querySelector('#publish-selected')?.addEventListener('click', showBatchPublish);
  document.querySelector('#find-search')?.addEventListener('click', () => { const query = document.querySelector('#find-input').value.trim(); if (!query) { toast('先输入你想找的商品'); return; } window.open(get1688SearchUrl(query), '_blank', 'noopener,noreferrer'); });
  document.querySelector('#bulk-source-links')?.addEventListener('input', (event) => { state.sourcingLinks = event.currentTarget.value; state.sourceImportPreview = null; document.querySelector('#source-import-results').innerHTML = ''; });
  document.querySelector('#validate-bulk-links')?.addEventListener('click', () => {
    const input = document.querySelector('#bulk-source-links').value;
    state.sourcingLinks = input;
    if (!input.trim()) { toast('先粘贴一条或多条 1688 商品链接'); return; }
    const existingUrls = state.products.map((product) => product.sourceUrl).filter(Boolean);
    state.sourceImportPreview = parse1688Links(input, existingUrls);
    render();
  });
  document.querySelector('#save-bulk-links')?.addEventListener('click', saveBulkSourceLinks);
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
  document.querySelectorAll('[data-procurement-order]').forEach((button) => button.onclick = () => createProcurementFromOrder(button.dataset.procurementOrder));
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
