const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const pool = require('./db');

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const COOKIE = 'labloan_session';
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 12); // mismo costo aunque el usuario no exista

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 10,
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Demasiados intentos' },
});

const authRouter = express.Router();

authRouter.post('/login', loginLimiter, wrap(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Datos invalidos' });
  const { email, password } = parsed.data;
  const r = await pool.query('SELECT id, password_hash FROM users WHERE email = $1', [email.toLowerCase()]);
  const user = r.rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({ error: 'Credenciales invalidas' });
  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '1h' });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production', maxAge: 3600_000,
  });
  res.json({ ok: true });
}));

authRouter.post('/logout', (req, res) => {
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

// Autenticacion + membresia: la organizacion y el rol SIEMPRE salen de la base, nunca del cliente
const requireAuth = wrap(async (req, res, next) => {
  const token = req.cookies[COOKIE];
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Sesion invalida' });
  }
  const r = await pool.query('SELECT org_id, role FROM memberships WHERE user_id = $1 LIMIT 1', [payload.sub]);
  if (!r.rows[0]) return res.status(403).json({ error: 'Sin membresia' });
  req.user = { id: payload.sub };
  req.ctx = { orgId: r.rows[0].org_id, role: r.rows[0].role };
  next();
});

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.ctx.role) ? next() : res.status(403).json({ error: 'Permiso insuficiente' });

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ userId: req.user.id, orgId: req.ctx.orgId, role: req.ctx.role });
});

module.exports = { authRouter, requireAuth, requireRole, wrap };
