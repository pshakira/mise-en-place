const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

// Schema lives in server/migrations/, applied by server/migrate.js.
// The old initDB() used CREATE TABLE IF NOT EXISTS, which silently does nothing
// to an existing table — it could not express any of the changes this revision
// needs, so it was retired rather than extended.
module.exports = { pool };
