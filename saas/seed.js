require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const PASSWORD = process.env.SEED_PASSWORD;
if (!PASSWORD) { console.error('Falta SEED_PASSWORD en .env'); process.exit(1); }

const orgs = ['Laboratorio de Redes', 'Laboratorio de Electronica'];
const users = [
  { email: 'admin.a@labloan.test',   org: 0, role: 'admin' },
  { email: 'capt.a@labloan.test',    org: 0, role: 'capturista' },
  { email: 'lector.a@labloan.test',  org: 0, role: 'lector' },
  { email: 'admin.b@labloan.test',   org: 1, role: 'admin' },
  { email: 'capt.b@labloan.test',    org: 1, role: 'capturista' },
  { email: 'lector.b@labloan.test',  org: 1, role: 'lector' },
];

(async () => {
  const hash = await bcrypt.hash(PASSWORD, 12);
  const orgIds = [];
  for (const name of orgs) {
    const r = await pool.query(
      'INSERT INTO organizations (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
      [name]);
    orgIds.push(r.rows[0].id);
  }
  for (const u of users) {
    const r = await pool.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash RETURNING id',
      [u.email, hash]);
    await pool.query(
      'INSERT INTO memberships (user_id, org_id, role) VALUES ($1, $2, $3) ON CONFLICT (user_id, org_id) DO UPDATE SET role = EXCLUDED.role',
      [r.rows[0].id, orgIds[u.org], u.role]);
  }
  console.log('Seed listo: 2 organizaciones, 6 usuarios');
  await pool.end();
})().catch(e => { console.error(e); process.exit(1); });
