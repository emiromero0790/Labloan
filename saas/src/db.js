const { Pool } = require('pg');
const fs = require('fs');

// Para RDS usaremos DB_SSL=true y DB_CA=<ruta al certificado raiz de AWS>
const ssl = process.env.DB_SSL === 'true'
  ? { rejectUnauthorized: true, ca: process.env.DB_CA ? fs.readFileSync(process.env.DB_CA) : undefined }
  : false;

module.exports = new Pool({ connectionString: process.env.DATABASE_URL, ssl });
