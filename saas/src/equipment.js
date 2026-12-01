const express = require('express');
const { z } = require('zod');
const pool = require('./db');
const { requireAuth, requireRole, wrap } = require('./auth');
const { recordEvent, listEvents } = require('./events');

const router = express.Router();
router.use(requireAuth);

const idSchema = z.string().uuid();
const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  serial: z.string().trim().min(1).max(50),
}).strict();
const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  serial: z.string().trim().min(1).max(50).optional(),
  status: z.enum(['disponible', 'prestado', 'baja']).optional(),
}).strict().refine(o => Object.keys(o).length > 0, { message: 'Sin cambios' });

const COLS = 'id, name, serial, status, created_at';

// Si DynamoDB falla, la operacion principal ya ocurrio: se registra el fallo y se responde igual.
// (En produccion se usaria un patron outbox para garantizar la consistencia.)
async function safeEvent(req, equipmentId, type, detail) {
  try {
    await recordEvent({ orgId: req.ctx.orgId, equipmentId, type, userId: req.user.id, detail });
  } catch (e) {
    console.error(JSON.stringify({ id: req.id, event_failed: type, error: e.name }));
  }
}

router.get('/', wrap(async (req, res) => {
  const r = await pool.query(
    `SELECT ${COLS} FROM equipment WHERE org_id = $1 ORDER BY created_at DESC`, [req.ctx.orgId]);
  res.json(r.rows);
}));

router.get('/:id', wrap(async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Id invalido' });
  const r = await pool.query(
    `SELECT ${COLS} FROM equipment WHERE id = $1 AND org_id = $2`, [req.params.id, req.ctx.orgId]);
  if (!r.rows[0]) return res.status(404).json({ error: 'No encontrado' });
  res.json(r.rows[0]);
}));

router.get('/:id/events', wrap(async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Id invalido' });
  const own = await pool.query(
    'SELECT 1 FROM equipment WHERE id = $1 AND org_id = $2', [req.params.id, req.ctx.orgId]);
  if (!own.rows[0]) return res.status(404).json({ error: 'No encontrado' });
  res.json(await listEvents({ orgId: req.ctx.orgId, equipmentId: req.params.id }));
}));

router.post('/', requireRole('capturista'), wrap(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Datos invalidos' });
  try {
    const r = await pool.query(
      `INSERT INTO equipment (org_id, name, serial) VALUES ($1, $2, $3) RETURNING ${COLS}`,
      [req.ctx.orgId, parsed.data.name, parsed.data.serial]);
    await safeEvent(req, r.rows[0].id, 'EQUIPO_CREADO', { name: r.rows[0].name, serial: r.rows[0].serial });
    res.status(201).json(r.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Serial duplicado' });
    throw e;
  }
}));

router.put('/:id', requireRole('capturista'), wrap(async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Id invalido' });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Datos invalidos' });
  // las columnas salen de un esquema estricto; los valores van siempre parametrizados
  const entries = Object.entries(parsed.data);
  const sets = entries.map(([k], i) => `${k} = $${i + 3}`).join(', ');
  try {
    const r = await pool.query(
      `UPDATE equipment SET ${sets} WHERE id = $1 AND org_id = $2 RETURNING ${COLS}`,
      [req.params.id, req.ctx.orgId, ...entries.map(([, v]) => v)]);
    if (!r.rows[0]) return res.status(404).json({ error: 'No encontrado' });
    await safeEvent(req, r.rows[0].id, 'EQUIPO_ACTUALIZADO', parsed.data);
    res.json(r.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Serial duplicado' });
    throw e;
  }
}));

router.delete('/:id', requireRole('capturista'), wrap(async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Id invalido' });
  try {
    const r = await pool.query(
      'DELETE FROM equipment WHERE id = $1 AND org_id = $2 RETURNING id', [req.params.id, req.ctx.orgId]);
    if (!r.rows[0]) return res.status(404).json({ error: 'No encontrado' });
    await safeEvent(req, r.rows[0].id, 'EQUIPO_ELIMINADO', {});
    res.status(204).end();
  } catch (e) {
    if (e.code === '23503') return res.status(409).json({ error: 'Tiene prestamos asociados' });
    throw e;
  }
}));

module.exports = { equipmentRouter: router };
