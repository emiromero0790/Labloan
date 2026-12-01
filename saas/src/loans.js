const express = require('express');
const { z } = require('zod');
const pool = require('./db');
const { requireAuth, requireRole, wrap } = require('./auth');
const { recordEvent } = require('./events');

const router = express.Router();
router.use(requireAuth);

const idSchema = z.string().uuid();
const createSchema = z.object({
  equipmentId: z.string().uuid(),
  borrower: z.string().trim().min(1).max(100),
}).strict();

async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

async function safeEvent(req, equipmentId, type, detail) {
  try {
    await recordEvent({ orgId: req.ctx.orgId, equipmentId, type, userId: req.user.id, detail });
  } catch (e) {
    console.error(JSON.stringify({ id: req.id, event_failed: type, error: e.name }));
  }
}

router.get('/', wrap(async (req, res) => {
  const r = await pool.query(
    `SELECT l.id, l.equipment_id, e.name AS equipment, l.borrower, l.loaned_at, l.returned_at
       FROM loans l JOIN equipment e ON e.id = l.equipment_id AND e.org_id = l.org_id
      WHERE l.org_id = $1 ORDER BY l.loaned_at DESC`, [req.ctx.orgId]);
  res.json(r.rows);
}));

router.post('/', requireRole('capturista'), wrap(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Datos invalidos' });
  const { equipmentId, borrower } = parsed.data;
  const out = await withTx(async c => {
    const eq = await c.query(
      'SELECT status FROM equipment WHERE id = $1 AND org_id = $2 FOR UPDATE', [equipmentId, req.ctx.orgId]);
    if (!eq.rows[0]) return { code: 404, body: { error: 'No encontrado' } };
    if (eq.rows[0].status !== 'disponible') return { code: 409, body: { error: 'Equipo no disponible' } };
    const l = await c.query(
      `INSERT INTO loans (org_id, equipment_id, borrower, created_by) VALUES ($1, $2, $3, $4)
       RETURNING id, equipment_id, borrower, loaned_at, returned_at`,
      [req.ctx.orgId, equipmentId, borrower, req.user.id]);
    await c.query("UPDATE equipment SET status = 'prestado' WHERE id = $1 AND org_id = $2", [equipmentId, req.ctx.orgId]);
    return { code: 201, body: l.rows[0] };
  });
  if (out.code === 201) await safeEvent(req, equipmentId, 'PRESTAMO_REGISTRADO', { borrower, loanId: out.body.id });
  res.status(out.code).json(out.body);
}));

router.post('/:id/return', requireRole('capturista'), wrap(async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Id invalido' });
  const out = await withTx(async c => {
    const l = await c.query(
      'SELECT equipment_id FROM loans WHERE id = $1 AND org_id = $2 AND returned_at IS NULL FOR UPDATE',
      [req.params.id, req.ctx.orgId]);
    if (!l.rows[0]) return { code: 404, body: { error: 'No encontrado' } };
    const upd = await c.query(
      'UPDATE loans SET returned_at = now() WHERE id = $1 AND org_id = $2 RETURNING id, equipment_id, borrower, loaned_at, returned_at',
      [req.params.id, req.ctx.orgId]);
    await c.query("UPDATE equipment SET status = 'disponible' WHERE id = $1 AND org_id = $2",
      [l.rows[0].equipment_id, req.ctx.orgId]);
    return { code: 200, body: upd.rows[0] };
  });
  if (out.code === 200) await safeEvent(req, out.body.equipment_id, 'DEVOLUCION_REGISTRADA', { loanId: out.body.id });
  res.status(out.code).json(out.body);
}));

module.exports = { loansRouter: router };
