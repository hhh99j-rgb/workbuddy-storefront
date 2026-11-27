const { products } = await import(`./products.js${new URL(import.meta.url).search}`);

const mount = document.querySelector('#storefront');
const storageKey = 'workbuddy-demo-cart-v1';
let cart = readCart();
let activeCategory = '全部';
let query = '';
let selectedVariant = null;
let selectedColor = null;

function readCart() {
  try { return JSON.parse(localStorage.getItem(storageKey) || '[]'); }
  catch { return []; }
}

function money(value) { return `¥${Number(value).toFixed(2)}`; }
function shownPrice(product) { const values = product.variants?.map((variant) => Number(variant.price)).filter((value) => value > 0) || []; return values.length ? (Math.min(...values) === Math.max(...values) ? money(values[0]) : `${money(Math.min(...values))} 起`) : money(product.price); }
function escape(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function saveCart() { localStorage.setItem(storageKey, JSON.stringify(cart)); }
function visibleProducts() {
  return products.filter((product) => (activeCategory === '全部' || product.category === activeCategory)
    && `${product.name} ${product.category}`.toLowerCase().includes(query.toLowerCase()));
}

function render() {
  const list = visibleProducts();
  const categories = ['全部', ...new Set(products.map((product) => product.category))];
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);
  mount.innerHTML = `<div class="store-shell">
    <header class="store-nav"><a class="wordmark" href="#top"><span>轻</span><b>轻铺好物</b></a><nav><a href="#catalog">全部好物</a><a href="#service">购物说明</a></nav><div class="nav-actions"><button type="button" class="order-trigger" data-orders>演示订单</button><button type="button" class="cart-trigger" data-cart>购物车 <b>${count}</b></button></div></header>
    <main id="top">
      <section class="hero"><div class="hero-copy"><p class="eyebrow">轻铺好物 · 日常精选</p><h1>好用的小物，<br>让日子更顺手。</h1><p>挑选日常用得上的小物件。浏览商品、查看售价、加入购物车；本页面为体验演示，不接受真实付款或收集收货信息。</p><a class="button primary" href="#catalog">浏览精选商品</a></div><div class="hero-photo"><img src="${products[1].image}" alt="便携随行杯商品照片"><span>日常精选<br>用得顺手</span></div></section>
      <section class="catalog" id="catalog"><div class="section-head"><div><p class="eyebrow">轻铺精选</p><h2>挑一件，马上开始。</h2></div><label class="search">搜索商品<input type="search" data-search placeholder="名称或类别" value="${escape(query)}"></label></div>
        <div class="categories">${categories.map((category) => `<button type="button" class="category ${activeCategory === category ? 'active' : ''}" data-category="${escape(category)}">${escape(category)}</button>`).join('')}</div>
        <div class="product-grid">${list.length ? list.map((product) => `<article class="product"><a class="product-photo" href="#product-${escape(product.id)}" data-product="${escape(product.id)}"><img src="${escape(product.image)}" alt="${escape(product.name)}" loading="lazy"></a><div class="product-info"><p>${escape(product.category)}</p><h3>${escape(product.name)}</h3><strong>${shownPrice(product)}</strong><div class="product-actions"><button type="button" class="button quiet" data-add="${escape(product.id)}">加入购物车</button><button type="button" class="button primary" data-buy="${escape(product.id)}">立即购买</button></div></div></article>`).join('') : '<p class="empty">没有找到商品，换个名称试试。</p>'}</div>
      </section>
      <section class="service" id="service"><div><b>演示购物车</b><span>仅保存在当前浏览器</span></div><div><b>演示订单</b><span>不收集真实地址或手机号</span></div><div><b>真实经营</b><span>尚未接通真实库存、客服、物流或支付</span></div></section>
      <section class="notice"><p class="eyebrow">体验说明</p><h2>这是可浏览的店铺演示。</h2><p>商品图片用于页面展示，规格、库存、配送、售后和图片授权均未在此验证。点击购买只生成本机演示订单，不会向商家下单，也不会发生扣款。</p></section>
    </main><footer><a class="wordmark" href="#top"><span>轻</span><b>轻铺好物</b></a><span>演示店铺 · 不提供真实交易</span><a href="#service">购物说明</a></footer><div id="dialog-root"></div></div>`;
  bind();
}

function bind() {
  mount.querySelector('[data-search]')?.addEventListener('input', (event) => { query = event.currentTarget.value; const start = event.currentTarget.selectionStart; render(); const input = mount.querySelector('[data-search]'); input.focus(); input.setSelectionRange(start, start); });
  mount.querySelectorAll('[data-category]').forEach((button) => button.addEventListener('click', () => { activeCategory = button.dataset.category; render(); }));
  mount.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', () => add(button.dataset.add)));
  mount.querySelectorAll('[data-buy]').forEach((button) => button.addEventListener('click', () => { cart = [{ productId: button.dataset.buy, quantity: 1 }]; saveCart(); openCart(true); }));
  mount.querySelector('[data-cart]')?.addEventListener('click', () => openCart());
  mount.querySelectorAll('[data-product]').forEach((link) => link.addEventListener('click', (event) => { event.preventDefault(); openProduct(link.dataset.product); }));
  mount.querySelector('[data-orders]')?.addEventListener('click', openOrders);
}

function add(id, variantId = null) {
  const line = cart.find((item) => item.productId === id && item.variantId === variantId);
  if (line) line.quantity += 1; else cart.push({ productId: id, variantId, quantity: 1 });
  saveCart(); render(); toast('已加入演示购物车');
}

function overlay(content) {
  const root = mount.querySelector('#dialog-root');
  root.innerHTML = `<div class="overlay" data-overlay><section class="dialog" role="dialog" aria-modal="true">${content}</section></div>`;
  root.querySelector('[data-overlay]').addEventListener('click', (event) => { if (event.target === event.currentTarget) root.innerHTML = ''; });
  root.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => { root.innerHTML = ''; }));
}

function openProduct(id) {
  const product = products.find((item) => item.id === id);
  if (!product) return;
  const variants = product.variants || [];
  selectedVariant = variants.some((variant) => variant.id === selectedVariant) ? selectedVariant : variants[0]?.id || null;
  selectedColor = variants.some((variant) => variant.color === selectedColor) ? selectedColor : variants[0]?.color || null;
  const draw = () => {
    const colors = [...new Set(variants.map((variant) => variant.color))];
    const sizes = variants.filter((variant) => variant.color === selectedColor);
    const choices = variants.length ? `<div class="variant-picker"><b>选择颜色</b><div class="variant-colors">${colors.map((color) => `<button type="button" class="variant color ${color === selectedColor ? 'active' : ''}" data-color="${escape(color)}">${escape(color)}</button>`).join('')}</div><b>选择尺寸与售价</b><div class="variant-sizes">${sizes.map((variant) => `<button type="button" class="variant size ${variant.id === selectedVariant ? 'active' : ''}" data-variant="${escape(variant.id)}"><span>${escape(variant.size)} · ${money(variant.price || product.price)}</span><small>利润规则生成售价 · 店铺可接单 ${variant.stock} 件</small></button>`).join('')}</div></div>` : '';
    const active = variants.find((variant) => variant.id === selectedVariant);
    overlay(`<button class="close" data-close aria-label="关闭">×</button><div class="detail"><img src="${escape(product.image)}" alt="${escape(product.name)}"><div><p class="eyebrow">${escape(product.category)}</p><h2>${escape(product.name)}</h2><strong>${money(active?.price || product.price)}</strong><p>${escape(product.description)}</p>${choices}<p class="fine-print">下单后由店主确认货源与配送；当前公开站不收取真实付款。</p><div class="product-actions"><button class="button quiet" data-detail-add="${escape(id)}">加入购物车</button><button class="button primary" data-detail-buy="${escape(id)}">立即购买</button></div></div></div>`);
    mount.querySelectorAll('[data-color]').forEach((button) => button.addEventListener('click', () => { selectedColor = button.dataset.color; selectedVariant = variants.find((variant) => variant.color === selectedColor)?.id || null; draw(); }));
    mount.querySelectorAll('[data-variant]').forEach((button) => button.addEventListener('click', () => { selectedVariant = button.dataset.variant; draw(); }));
    mount.querySelector('[data-detail-add]')?.addEventListener('click', () => { add(id, selectedVariant); mount.querySelector('#dialog-root').innerHTML = ''; });
    mount.querySelector('[data-detail-buy]')?.addEventListener('click', () => { cart = [{ productId: id, variantId: selectedVariant, quantity: 1 }]; saveCart(); openCart(true); });
  };
  draw();
}

function cartLines() {
  return cart.map((line) => {
    const product = products.find((item) => item.id === line.productId);
    if (!product) return '';
    const variant = product.variants?.find((item) => item.id === line.variantId);
    return `<article class="cart-line"><img src="${escape(product.image)}" alt=""><div><b>${escape(product.name)}</b><small>${variant ? `${escape(variant.color)} · ${escape(variant.size)} · ` : ''}${money(variant?.price || product.price)} × ${line.quantity}</small></div><div class="quantity"><button type="button" data-quantity="-1" data-id="${escape(product.id)}" data-variant-id="${escape(line.variantId || '')}" aria-label="减少">−</button><span>${line.quantity}</span><button type="button" data-quantity="1" data-id="${escape(product.id)}" data-variant-id="${escape(line.variantId || '')}" aria-label="增加">+</button></div></article>`;
  }).join('');
}

function openCart(checkout = false) {
  const total = cart.reduce((sum, line) => { const product = products.find((item) => item.id === line.productId); const variant = product?.variants?.find((item) => item.id === line.variantId); return sum + (variant?.price || product?.price || 0) * line.quantity; }, 0);
  overlay(`<button class="close" data-close aria-label="关闭">×</button><p class="eyebrow">演示购物车</p><h2>${checkout ? '确认演示订单' : '购物车'}</h2><div class="cart-lines">${cart.length ? cartLines() : '<p class="empty">购物车还是空的。</p>'}</div><div class="total"><span>商品合计</span><b>${money(total)}</b></div><p class="fine-print">不需要输入姓名、手机号、地址或支付信息。提交后仅在当前浏览器生成演示记录，不会真实下单或扣款。</p>${cart.length ? `<button type="button" class="button primary full" data-demo-order>生成演示订单</button>` : ''}`);
  mount.querySelectorAll('[data-quantity]').forEach((button) => button.addEventListener('click', () => {
    const item = cart.find((line) => line.productId === button.dataset.id && String(line.variantId || '') === String(button.dataset.variantId || ''));
    if (item) item.quantity = Math.max(1, item.quantity + Number(button.dataset.quantity));
    saveCart(); openCart(checkout);
  }));
  mount.querySelector('[data-demo-order]')?.addEventListener('click', createDemoOrder);
}

function createDemoOrder() {
  const orders = readOrders();
  const id = `DEMO-${Date.now().toString().slice(-8)}`;
  const lines = cart.map((line) => ({ ...line }));
  orders.unshift({ id, lines, createdAt: new Date().toISOString(), status: '演示订单已创建', payment: '未收款，仅本机记录' });
  localStorage.setItem('workbuddy-demo-orders-v1', JSON.stringify(orders));
  cart = []; saveCart();
  overlay(`<div class="success"><p class="eyebrow">演示完成</p><h2>本机演示订单已创建</h2><p>订单号 <b>${escape(id)}</b></p><p>没有真实下单、支付或向商家发送信息。</p><button type="button" class="button primary" data-show-orders>查看演示订单</button></div>`);
  mount.querySelector('[data-show-orders]')?.addEventListener('click', openOrders);
}

function readOrders() {
  try { return JSON.parse(localStorage.getItem('workbuddy-demo-orders-v1') || '[]'); }
  catch { return []; }
}

function openOrders() {
  const orders = readOrders();
  overlay(`<button class="close" data-close aria-label="关闭">×</button><p class="eyebrow">当前浏览器记录</p><h2>演示订单</h2>${orders.length ? `<div class="order-list">${orders.map((order) => `<article><b>${escape(order.id)}</b><span>${escape(order.status)} · ${escape(order.payment)}</span><small>${new Date(order.createdAt).toLocaleString('zh-CN')}</small></article>`).join('')}</div>` : '<p class="empty">当前浏览器还没有演示订单。</p>'}<p class="fine-print">订单保存在本机浏览器，清除浏览器数据后会消失；其他设备无法查询。</p>`);
}

function toast(message) {
  const existing = mount.querySelector('.toast');
  if (existing) existing.remove();
  const item = document.createElement('div'); item.className = 'toast'; item.setAttribute('role', 'status'); item.textContent = message;
  mount.append(item); setTimeout(() => item.remove(), 1800);
}

render();
