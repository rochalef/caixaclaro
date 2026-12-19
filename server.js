'use strict';
const express = require('express');
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');

const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';
const TZ = process.env.TZ_NAME || 'America/Bahia';

if (!process.env.DATABASE_URL) { console.error('Defina a variável DATABASE_URL.'); process.exit(1); }
if (PROD && !process.env.SESSION_SECRET) { console.error('Defina a variável SESSION_SECRET.'); process.exit(1); }

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

const app = express();
if (PROD) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      fontSrc: ['https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
}));
app.use(express.json({ limit: '10kb' }));

// Proteção simples contra requisições de outros sites (CSRF)
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    try { if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Origem não permitida.' }); }
    catch (e) { return res.status(403).json({ error: 'Origem inválida.' }); }
  }
  next();
});

app.use(session({
  name: 'cc.sid',
  store: new PgStore({ pool, createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || 'segredo-apenas-para-desenvolvimento',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 30 * 24 * 3600 * 1000 },
}));

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde alguns minutos.' } });
const chatLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas mensagens seguidas. Aguarde um instante.' } });
const needUser = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'Faça login para continuar.' }));

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const DUMMY_HASH = bcrypt.hashSync('senha-falsa-para-igualar-o-tempo', 12);

// ---------- interpretação das mensagens ----------
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function parseValue(t) {
  const m = t.match(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!m) return null;
  let s = m[1];
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const v = parseFloat(s);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
}
function classify(t) {
  const n = norm(t);
  if (/(vendi|venda|recebi|ganhei|entrou|entrada|faturei)/.test(n)) return 'sale';
  // Gastos da casa pagos com o caixa são retiradas pessoais.
  if (/(tirei|retirei|peguei|retirada|pessoal|pra mim|para mim|pra casa|para casa|com a casa|na minha casa|despesa de casa|gasto de casa|de casa|em casa)/.test(n)) return 'draw';
  if (/(gastei|paguei|comprei|gasto|despesa|saiu|fornecedor|gasolina|aluguel|pagamento)/.test(n)) return 'cost';
  return null;
}
const LABEL = { sale: 'venda', cost: 'gasto do negócio', draw: 'retirada pessoal' };

// ---------- consultas ----------
const WEEK_START = `(date_trunc('week', now() AT TIME ZONE $2::text) AT TIME ZONE $2::text)`;
async function getTotals(uid) {
  const r = await pool.query(
    `SELECT type, COALESCE(SUM(amount),0)::float8 AS total, COUNT(*)::int AS n
       FROM entries WHERE user_id = $1 AND created_at >= ${WEEK_START} GROUP BY type`, [uid, TZ]);
  const t = { sale: 0, cost: 0, draw: 0, count: 0 };
  r.rows.forEach((x) => { t[x.type] = x.total; t.count += x.n; });
  t.profit = Math.round((t.sale - t.cost) * 100) / 100;
  t.avail = Math.round((t.profit - t.draw) * 100) / 100;
  return t;
}
async function snapshot(uid, withMessages) {
  const out = { totals: await getTotals(uid) };
  const e = await pool.query(
    `SELECT id, type, amount::float8 AS amount, note, created_at FROM entries
      WHERE user_id = $1 AND created_at >= ${WEEK_START} ORDER BY id DESC LIMIT 40`, [uid, TZ]);
  out.entries = e.rows;
  if (withMessages) {
    const m = await pool.query(
      `SELECT id, role, body, is_audio, created_at FROM messages WHERE user_id = $1 ORDER BY id DESC LIMIT 150`, [uid]);
    out.messages = m.rows.reverse();
  }
  return out;
}
async function addMessage(uid, role, body, isAudio) {
  const r = await pool.query(
    `INSERT INTO messages (user_id, role, body, is_audio) VALUES ($1,$2,$3,$4) RETURNING id, role, body, is_audio, created_at`,
    [uid, role, body, !!isAudio]);
  return r.rows[0];
}
const greeting = (name) => `Oi, ${name.split(' ')[0]}! Eu sou o CaixaClaro. Me conte o que você vendeu, gastou e retirou, digitando ou falando. Quando quiser saber quanto sobrou, escreva “resumo”.`;

function summaryText(t) {
  if (!t.count) return 'Ainda não há registros nesta semana. Me conte uma venda, por exemplo: “vendi 50 Pix”.';
  let s = `Resumo da semana\n\nEntrou: ${brl.format(t.sale)}\nGastos do negócio: ${brl.format(t.cost)}\nLucro: ${brl.format(t.profit)}\nJá retirou: ${brl.format(t.draw)}\n\n`;
  s += t.avail >= 0
    ? `Você ainda pode retirar até ${brl.format(t.avail)} sem tirar dinheiro do negócio.`
    : `Atenção: você retirou ${brl.format(-t.avail)} a mais do que o negócio lucrou. Esse dinheiro faz falta para pagar fornecedores.`;
  return s;
}

// ---------- rotas ----------
app.get('/healthz', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); }));

function validCreds(email, password) {
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 200) return 'Digite um e-mail válido.';
  if (typeof password !== 'string' || password.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (password.length > 72) return 'A senha pode ter no máximo 72 caracteres.';
  return null;
}
function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.id;
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

app.post('/api/register', authLimiter, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 80);
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = req.body.password;
  if (!name) return res.status(400).json({ error: 'Digite seu nome.' });
  const bad = validCreds(email, password);
  if (bad) return res.status(400).json({ error: bad });
  const hash = await bcrypt.hash(password, 12);
  let user;
  try {
    const r = await pool.query('INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id, name, email', [name, email, hash]);
    user = r.rows[0];
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Já existe uma conta com esse e-mail. Use Entrar.' });
    throw e;
  }
  await addMessage(user.id, 'bot', greeting(user.name), false);
  await startSession(req, user);
  res.status(201).json({ user: { name: user.name, email: user.email } });
}));

app.post('/api/login', authLimiter, wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const r = await pool.query('SELECT id, name, email, password_hash FROM users WHERE email = $1', [email]);
  const user = r.rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  await startSession(req, user);
  res.json({ user: { name: user.name, email: user.email } });
}));

app.post('/api/logout', wrap(async (req, res) => {
  req.session.destroy(() => { res.clearCookie('cc.sid'); res.json({ ok: true }); });
}));

app.get('/api/me', needUser, wrap(async (req, res) => {
  const r = await pool.query('SELECT name, email FROM users WHERE id = $1', [req.session.userId]);
  if (!r.rows[0]) return res.status(401).json({ error: 'Sessão expirada.' });
  res.json({ user: r.rows[0] });
}));

app.get('/api/state', needUser, wrap(async (req, res) => {
  res.json(await snapshot(req.session.userId, true));
}));

app.post('/api/chat', needUser, chatLimiter, wrap(async (req, res) => {
  const uid = req.session.userId;
  const text = String(req.body.text || '').trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: 'Mensagem vazia.' });
  const me = await addMessage(uid, 'me', text, req.body.audio === true);
  const n = norm(text);
  let reply;
  if (/^(resumo|saldo|quanto sobrou)/.test(n)) {
    reply = summaryText(await getTotals(uid));
  } else if (/^desfazer/.test(n)) {
    const d = await pool.query(
      `DELETE FROM entries WHERE id = (SELECT id FROM entries WHERE user_id = $1 ORDER BY id DESC LIMIT 1) RETURNING type, amount::float8 AS amount`, [uid]);
    reply = d.rows[0] ? `Apaguei o último registro: ${LABEL[d.rows[0].type]} de ${brl.format(d.rows[0].amount)}.` : 'Não há nada para desfazer.';
  } else {
    const v = parseValue(text), type = classify(text);
    if (v === null || type === null || v <= 0 || v > 9999999) {
      reply = 'Não entendi. Tente assim:\n• “vendi 50 Pix”\n• “gastei 30 gasolina”\n• “gastei 20 com a casa”';
    } else {
      await pool.query('INSERT INTO entries (user_id, type, amount, note) VALUES ($1,$2,$3,$4)', [uid, type, v, text]);
      const t = await getTotals(uid);
      if (type === 'sale') reply = `Anotei: venda de ${brl.format(v)}. O negócio já lucrou ${brl.format(t.profit)} nesta semana.`;
      else if (type === 'cost') reply = `Anotei: gasto do negócio de ${brl.format(v)}. Lucro até agora: ${brl.format(t.profit)}.`;
      else reply = `Anotei: retirada pessoal de ${brl.format(v)}. ` + (t.avail >= 0
        ? `Você ainda pode retirar ${brl.format(t.avail)}.`
        : `Cuidado: você já retirou mais do que o negócio lucrou (${brl.format(-t.avail)} a mais).`);
    }
  }
  const bot = await addMessage(uid, 'bot', reply, false);
  res.json({ me, reply: bot, ...(await snapshot(uid, false)) });
}));

app.delete('/api/data', needUser, wrap(async (req, res) => {
  const uid = req.session.userId;
  await pool.query('DELETE FROM entries WHERE user_id = $1', [uid]);
  await pool.query('DELETE FROM messages WHERE user_id = $1', [uid]);
  const u = await pool.query('SELECT name FROM users WHERE id = $1', [uid]);
  await addMessage(uid, 'bot', greeting(u.rows[0].name), false);
  res.json(await snapshot(uid, true));
}));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Erro interno. Tente novamente em instantes.' });
});

(async () => {
  const schema = fs.readFileSync(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
  await pool.query(schema);
  app.listen(PORT, () => console.log(`CaixaClaro rodando na porta ${PORT}`));
})().catch((e) => { console.error('Falha ao iniciar:', e.message); process.exit(1); });
