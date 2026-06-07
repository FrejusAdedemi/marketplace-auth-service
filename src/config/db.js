const { Pool } = require('pg');
const config = require('./env');
const pool = new Pool({ connectionString: config.database.url });
pool.on('error', (err) => console.error('[DB] Erreur:', err.message));
module.exports = pool;