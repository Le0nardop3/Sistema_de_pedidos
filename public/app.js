let products = [];
let categories = [];
let cart = [];
let currentCategory = 'Todos';
let whatsappNumber = '5583999999999';

const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function loadData() {
  const [configRes, catRes, prodRes] = await Promise.all([
    fetch('/api/config'),
    fetch('/api/categories'),
    fetch('/api/products')
  ]);
  whatsappNumber = (await configRes.json()).whatsappNumber;
  categories = await catRes.json();
  products = await prodRes.json();
  renderFilters();
  renderProducts();
  renderCart();
}

function renderFilters() {
  const filters = document.getElementById('filters');
  const names = ['Todos', ...categories.map(c => c.name)];
  filters.innerHTML = names.map(name => `<button class="filter-btn ${name === currentCategory ? 'active' : ''}" onclick="setCategory('${name}')">${name}</button>`).join('');
}

function setCategory(name) {
  currentCategory = name;
  renderFilters();
  renderProducts();
}

function renderProducts() {
  const list = currentCategory === 'Todos' ? products : products.filter(p => p.category_name === currentCategory);
  const container = document.getElementById('products');

  if (!list.length) {
    container.innerHTML = '<p class="empty">Nenhum produto disponível nessa categoria.</p>';
    return;
  }

  container.innerHTML = list.map(product => `
    <article class="product">
      <div class="product-img">${product.image ? `<img src="${product.image}" alt="${product.name}">` : '🍔'}</div>
      <div class="product-body">
        <span class="category">${product.category_name || 'Produto'}</span>
        <h3>${product.name}</h3>
        <p>${product.description || 'Produto delicioso preparado com qualidade.'}</p>
        <div class="product-footer">
          <strong class="price">${money(product.price)}</strong>
          <button class="add" onclick="addToCart(${product.id})">Adicionar</button>
        </div>
      </div>
    </article>
  `).join('');
}

function addToCart(id) {
  const product = products.find(p => p.id === id);
  if (!product) return;
  const item = cart.find(i => i.id === id);
  if (item) item.quantity += 1;
  else cart.push({ ...product, quantity: 1 });
  renderCart();
  document.getElementById('cart').classList.add('open');
}

function changeQty(id, delta) {
  const item = cart.find(i => i.id === id);
  if (!item) return;
  item.quantity += delta;
  if (item.quantity <= 0) cart = cart.filter(i => i.id !== id);
  renderCart();
}

function renderCart() {
  const cartItems = document.getElementById('cartItems');
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cart.reduce((sum, item) => sum + item.quantity * Number(item.price), 0);
  document.getElementById('cartCount').textContent = count;
  document.getElementById('cartTotal').textContent = money(total);

  if (!cart.length) {
    cartItems.innerHTML = '<p>Sua sacola está vazia.</p>';
    return;
  }

  cartItems.innerHTML = cart.map(item => `
    <div class="cart-item">
      <div>
        <strong>${item.name}</strong><br>
        <small>${item.quantity} x ${money(item.price)}</small>
      </div>
      <div class="cart-actions">
        <button onclick="changeQty(${item.id}, -1)">-</button>
        <strong>${item.quantity}</strong>
        <button onclick="changeQty(${item.id}, 1)">+</button>
      </div>
    </div>
  `).join('');
}

function sendOrder(event) {
  event.preventDefault();
  if (!cart.length) {
    alert('Adicione pelo menos um produto na sacola.');
    return;
  }

  const name = document.getElementById('customerName').value.trim();
  const address = document.getElementById('customerAddress').value.trim();
  const payment = document.getElementById('paymentMethod').value;
  const note = document.getElementById('orderNote').value.trim();
  const total = cart.reduce((sum, item) => sum + item.quantity * Number(item.price), 0);

  const itemsText = cart.map(item => `• ${item.quantity}x ${item.name} - ${money(item.quantity * item.price)}`).join('\n');
  const message = `Olá, gostaria de fazer um pedido:\n\n${itemsText}\n\nTotal: ${money(total)}\n\nNome: ${name}\nEndereço/Retirada: ${address}\nPagamento: ${payment}\nObservação: ${note || 'Nenhuma'}`;
  const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank');
}

document.getElementById('openCart').addEventListener('click', () => document.getElementById('cart').classList.add('open'));
document.getElementById('closeCart').addEventListener('click', () => document.getElementById('cart').classList.remove('open'));
document.getElementById('checkoutForm').addEventListener('submit', sendOrder);

loadData().catch(() => {
  document.getElementById('products').innerHTML = '<p>Não foi possível carregar o cardápio.</p>';
});
