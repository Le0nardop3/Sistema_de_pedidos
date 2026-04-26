const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const session = require('express-session');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 3000;
const WHATSAPP_NUMBER = process.env.WHATSAPP_NUMBER || '5583988061752';
const SESSION_SECRET = process.env.SESSION_SECRET || 'troque-essa-chave-em-producao';

const uploadsDir = path.join(__dirname, 'public', 'uploads');
const dataDir = path.join(__dirname, 'data');
const dbPath = path.join(dataDir, 'database.json');

if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

function defaultDb() {
  const password_hash = bcrypt.hashSync('admin123', 10);
  return {
    users: [{ id: 1, username: 'admin', password_hash }],
    audit_logs: [],
    access_logs: [],
    categories: [
      { id: 1, name: 'Açaí', sort_order: 1 },
      { id: 2, name: 'Lanches', sort_order: 2 },
      { id: 3, name: 'Bebidas', sort_order: 3 },
      { id: 4, name: 'Adicionais', sort_order: 4 }
    ],
    products: [
      { id: 1, name: 'Açaí 500ml', description: 'Açaí cremoso com banana, granola e leite condensado.', price: 18.90, category_id: 1, image: '', active: 1, featured: 1, created_at: new Date().toISOString() },
      { id: 2, name: 'Açaí 700ml', description: 'Porção reforçada para matar a fome de verdade.', price: 24.90, category_id: 1, image: '', active: 1, featured: 1, created_at: new Date().toISOString() },
      { id: 3, name: 'X-Burger Artesanal', description: 'Pão brioche, carne artesanal, queijo, salada e molho especial.', price: 19.90, category_id: 2, image: '', active: 1, featured: 1, created_at: new Date().toISOString() },
      { id: 4, name: 'X-Bacon', description: 'Hambúrguer, queijo, bacon crocante, salada e molho da casa.', price: 24.90, category_id: 2, image: '', active: 1, featured: 0, created_at: new Date().toISOString() },
      { id: 5, name: 'Refrigerante Lata', description: 'Lata 350ml bem gelada.', price: 6.00, category_id: 3, image: '', active: 1, featured: 0, created_at: new Date().toISOString() },
      { id: 6, name: 'Adicional de Leite Ninho', description: 'Porção extra para seu açaí.', price: 3.50, category_id: 4, image: '', active: 1, featured: 0, created_at: new Date().toISOString() }
    ]
  };
}

function readDb() {
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify(defaultDb(), null, 2), 'utf8');
  }
  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
  if (!Array.isArray(db.access_logs)) db.access_logs = [];
  return db;
}

function writeDb(db) {
  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');
}

function nextId(rows) {
  return rows.length ? Math.max(...rows.map(r => Number(r.id) || 0)) + 1 : 1;
}

function productWithCategory(product, db) {
  const cat = db.categories.find(c => Number(c.id) === Number(product.category_id));
  return { ...product, category_name: cat ? cat.name : '' };
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}

function logAudit(req, action, details = {}) {
  try {
    const db = readDb();
    const user = db.users.find(u => Number(u.id) === Number(req.session && req.session.userId));
    db.audit_logs.unshift({
      id: nextId(db.audit_logs),
      action,
      details,
      user: user ? user.username : 'sistema',
      ip: clientIp(req),
      created_at: new Date().toISOString()
    });
    db.audit_logs = db.audit_logs.slice(0, 500);
    writeDb(db);
  } catch (err) {
    console.error('Erro ao gravar auditoria:', err.message);
  }
}

function logAccess(req, page = 'loja') {
  try {
    const db = readDb();
    db.access_logs.unshift({
      id: nextId(db.access_logs),
      page,
      path: req.originalUrl,
      ip: clientIp(req),
      user_agent: req.headers['user-agent'] || '',
      created_at: new Date().toISOString()
    });
    db.access_logs = db.access_logs.slice(0, 1000);
    writeDb(db);
  } catch (err) {
    console.error('Erro ao gravar acesso:', err.message);
  }
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 8 }
}));

app.get('/', (req, res) => {
  logAccess(req, 'loja');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.use(express.static(path.join(__dirname, 'public')));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    cb(ok ? null : new Error('Formato inválido. Use JPG, PNG ou WEBP.'), ok);
  },
  limits: { fileSize: 3 * 1024 * 1024 }
});

function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.status(401).json({ error: 'Não autorizado' });
}

app.get('/api/config', (req, res) => {
  res.json({ whatsappNumber: WHATSAPP_NUMBER });
});

app.get('/api/categories', (req, res) => {
  const db = readDb();
  const rows = [...db.categories].sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name));
  res.json(rows);
});

app.get('/api/products', (req, res) => {
  const db = readDb();
  const rows = db.products
    .filter(p => Number(p.active) === 1)
    .map(p => productWithCategory(p, db))
    .sort((a, b) => (Number(b.featured) - Number(a.featured)) || (Number(b.id) - Number(a.id)));
  res.json(rows);
});

app.post('/api/login', (req, res) => {
  const db = readDb();
  const { username, password } = req.body;
  const user = db.users.find(u => u.username === String(username || ''));
  if (!user || !bcrypt.compareSync(String(password || ''), user.password_hash)) {
    logAudit(req, 'tentativa de login falhou', { username: String(username || '') });
    return res.status(401).json({ error: 'Usuário ou senha inválidos' });
  }
  req.session.userId = user.id;
  logAudit(req, 'login no painel admin', { username: user.username });
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  logAudit(req, 'logout do painel admin');
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/admin/me', requireAuth, (req, res) => {
  const db = readDb();
  const user = db.users.find(u => Number(u.id) === Number(req.session.userId));
  res.json({ ok: true, username: user ? user.username : 'admin' });
});

app.put('/api/admin/account', requireAuth, (req, res) => {
  const db = readDb();
  const userIndex = db.users.findIndex(u => Number(u.id) === Number(req.session.userId));
  if (userIndex === -1) return res.status(404).json({ error: 'Usuário não encontrado.' });

  const currentPassword = String(req.body.currentPassword || '');
  const newUsername = String(req.body.username || '').trim();
  const newPassword = String(req.body.newPassword || '');
  const confirmPassword = String(req.body.confirmPassword || '');
  const user = db.users[userIndex];

  if (!bcrypt.compareSync(currentPassword, user.password_hash)) return res.status(400).json({ error: 'Senha atual incorreta.' });
  if (!newUsername || newUsername.length < 3) return res.status(400).json({ error: 'O usuário deve ter pelo menos 3 caracteres.' });
  if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
  if (newPassword !== confirmPassword) return res.status(400).json({ error: 'A confirmação da senha não confere.' });

  const usernameTaken = db.users.some(u => Number(u.id) !== Number(user.id) && u.username.toLowerCase() === newUsername.toLowerCase());
  if (usernameTaken) return res.status(400).json({ error: 'Esse usuário já está em uso.' });

  db.users[userIndex] = { ...user, username: newUsername, password_hash: bcrypt.hashSync(newPassword, 10) };
  writeDb(db);
  logAudit(req, 'alterou usuário/senha do admin', { novo_usuario: newUsername });
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/admin/products', requireAuth, (req, res) => {
  const db = readDb();
  const rows = db.products.map(p => productWithCategory(p, db)).sort((a, b) => Number(b.id) - Number(a.id));
  res.json(rows);
});

app.get('/api/admin/audit', requireAuth, (req, res) => {
  const db = readDb();
  res.json((db.audit_logs || []).slice(0, 200));
});

app.get('/api/admin/access-logs', requireAuth, (req, res) => {
  const db = readDb();
  const logs = db.access_logs || [];
  const today = new Date().toISOString().slice(0, 10);
  const uniqueIps = new Set(logs.map(l => l.ip)).size;
  const todayCount = logs.filter(l => String(l.created_at || '').startsWith(today)).length;
  res.json({ total: logs.length, today: todayCount, uniqueIps, logs: logs.slice(0, 200) });
});

app.post('/api/admin/categories', requireAuth, (req, res) => {
  const db = readDb();
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Informe o nome da categoria.' });
  if (db.categories.some(c => c.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: 'Essa categoria já existe.' });
  const category = { id: nextId(db.categories), name, sort_order: 99 };
  db.categories.push(category);
  writeDb(db);
  logAudit(req, 'criou categoria', { categoria: name });
  res.json(category);
});

app.post('/api/admin/products', requireAuth, upload.single('image'), (req, res) => {
  const db = readDb();
  const name = String(req.body.name || '').trim();
  const description = String(req.body.description || '').trim();
  const price = Number(req.body.price || 0);
  const category_id = Number(req.body.category_id || 0) || null;
  const active = req.body.active === '0' ? 0 : 1;
  const featured = req.body.featured === '1' ? 1 : 0;
  const image = req.file ? `/uploads/${req.file.filename}` : '';
  if (!name) return res.status(400).json({ error: 'Informe o nome do produto.' });
  if (!price || price <= 0) return res.status(400).json({ error: 'Informe um preço válido.' });
  const product = { id: nextId(db.products), name, description, price, category_id, image, active, featured, created_at: new Date().toISOString() };
  db.products.push(product);
  writeDb(db);
  logAudit(req, 'criou produto', { id: product.id, produto: product.name, preco: product.price });
  res.json({ ok: true, id: product.id });
});

app.put('/api/admin/products/:id', requireAuth, upload.single('image'), (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const index = db.products.findIndex(p => Number(p.id) === id);
  if (index === -1) return res.status(404).json({ error: 'Produto não encontrado.' });
  const current = db.products[index];
  const name = String(req.body.name || '').trim();
  const description = String(req.body.description || '').trim();
  const price = Number(req.body.price || 0);
  const category_id = Number(req.body.category_id || 0) || null;
  const active = req.body.active === '1' ? 1 : 0;
  const featured = req.body.featured === '1' ? 1 : 0;
  const image = req.file ? `/uploads/${req.file.filename}` : current.image;
  if (!name) return res.status(400).json({ error: 'Informe o nome do produto.' });
  if (!price || price <= 0) return res.status(400).json({ error: 'Informe um preço válido.' });
  db.products[index] = { ...current, name, description, price, category_id, image, active, featured };
  writeDb(db);
  logAudit(req, 'editou produto', { id, produto: name, preco: price, disponivel: active });
  res.json({ ok: true });
});

app.delete('/api/admin/products/:id', requireAuth, (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const product = db.products.find(p => Number(p.id) === id);
  db.products = db.products.filter(p => Number(p.id) !== id);
  writeDb(db);
  logAudit(req, 'excluiu produto', { id, produto: product ? product.name : 'produto não encontrado' });
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Mini loja rodando em http://localhost:${PORT}`);
  console.log('Painel admin: http://localhost:3000/admin/login.html');
});
