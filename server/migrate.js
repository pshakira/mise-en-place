// Minimal migration runner: numbered .sql files, applied in order, recorded in
// schema_migrations. Each file runs in its own transaction.
//
// Note on PRD M11: the PRD said "node-pg-migrate or similar". This is the
// "similar" — a ~60-line runner with no new dependency, chosen because the app
// could not be executed while it was written and an untested dependency was the
// larger risk. Swapping in node-pg-migrate later is mechanical: the .sql files
// carry over and schema_migrations is the same idea.
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { pool } = require('./db');

const DIR = path.join(__dirname, 'migrations');

function migrationFiles() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
}

async function ensureTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
}

async function appliedFilenames(client) {
  await ensureTable(client);
  const { rows } = await client.query('SELECT filename FROM schema_migrations');
  return new Set(rows.map(r => r.filename));
}

// Files on disk that the database has not recorded yet.
async function pending() {
  const client = await pool.connect();
  try {
    const applied = await appliedFilenames(client);
    return migrationFiles().filter(f => !applied.has(f));
  } finally {
    client.release();
  }
}

async function migrate() {
  const client = await pool.connect();
  try {
    const applied = await appliedFilenames(client);
    const todo = migrationFiles().filter(f => !applied.has(f));

    if (!todo.length) {
      console.log('No pending migrations.');
      return [];
    }

    for (const file of todo) {
      const sql = fs.readFileSync(path.join(DIR, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed and was rolled back: ${err.message}`);
      }
    }
    return todo;
  } finally {
    client.release();
  }
}

module.exports = { migrate, pending, migrationFiles };

if (require.main === module) {
  migrate()
    .then(() => pool.end())
    .catch(err => {
      console.error(err.message);
      pool.end().finally(() => process.exit(1));
    });
}
