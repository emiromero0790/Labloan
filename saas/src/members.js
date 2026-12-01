const express = require('express');
const { z } = require('zod');
const pool = require('./db');
const { requireAuth, requireRole, wrap } = require('./auth');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

const idSchema = z.string().uuid();
const roleSchema = z.object({ role: z.enum(['admin', 'capturista', 'lector']) }).strict();

router.get('/', wrap(async (req, res) => {
  const r = await pool.query(
    `SELECT u.id, u.email, m.role FROM memberships m
       JOIN users u ON u.id = m.user_id
      WHERE m.org_id = $1 ORDER BY u.email`, [req.ctx.orgId]);
  res.json(r.rows);
}));

router.put('/:userId', wrap(async (req, res) => {
  if (!idSchema.safeParse(req.params.userId).success) return res.status(400).json({ error: 'Id invalido' });
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Datos invalidos' });
  if (req.params.userId === req.user.id) return res.status(409).json({ error: 'No puedes cambiar tu propio rol' });
  // el WHERE incluye la organizacion del admin: un usuario de otra organizacion no existe para el
  const r = await pool.query(
    'UPDATE memberships SET role = $1 WHERE user_id = $2 AND org_id = $3 RETURNING user_id, role',
    [parsed.data.role, req.params.userId, req.ctx.orgId]);
  if (!r.rows[0]) return res.status(404).json({ error: 'No encontrado' });
  res.json(r.rows[0]);
}));

module.exports = { membersRouter: router };
