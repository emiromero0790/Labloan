require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const pool = require('./db');
const { authRouter, requireAuth, wrap } = require('./auth');
const { equipmentRouter } = require('./equipment');
const { membersRouter } = require('./members');
const { loansRouter } = require('./loans');

const app = express();
app.use(require('./originGuard'));
app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

// Registro de cada peticion: id, metodo, ruta y estado. Sin cuerpo, cookies ni secretos.
app.use((req, res, next) => {
  const id = crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  res.on('finish', () => {
    console.log(JSON.stringify({
      ts: new Date().toISOString(), id, method: req.method,
      path: req.originalUrl.split('?')[0], status: res.statusCode,
      user: req.user ? req.user.id : null,
    }));
  });
  next();
});

app.use(rateLimit({ windowMs: 60_000, limit: 100, standardHeaders: true, legacyHeaders: false }));

app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/me', requireAuth, wrap(async (req, res) => {
  const o = await pool.query('SELECT name FROM organizations WHERE id = $1', [req.ctx.orgId]);
  const u = await pool.query('SELECT email FROM users WHERE id = $1', [req.user.id]);
  res.json({ email: u.rows[0].email, org: o.rows[0].name, role: req.ctx.role });
}));

app.use('/api', authRouter);
app.use('/api/equipment', equipmentRouter);
app.use('/api/members', membersRouter);
app.use('/api/loans', loansRouter);

app.use((req, res) => res.status(404).json({ error: 'No encontrado' }));
app.use((err, req, res, next) => {
  console.error(JSON.stringify({ id: req.id, error: err.message }));
  res.status(500).json({ error: 'Error interno' });
});

module.exports = app;
