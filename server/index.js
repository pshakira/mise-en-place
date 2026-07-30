require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { pool } = require('./db');
const { pending } = require('./migrate');
const storage = require('./lib/storage');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
// Invoice photos arrive base64-encoded in the request body, which inflates them
// by about a third.
app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, '../public')));

// API routes
app.use('/api/suppliers', require('./routes/suppliers'));
app.use('/api/invoices', require('./routes/invoices'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/recipes', require('./routes/recipes'));
app.use('/api/stock', require('./routes/stock'));
app.use('/api/prices', require('./routes/prices'));

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', timestamp: new Date() }));

// Unknown API paths get JSON, not the SPA shell — otherwise a typo in a fetch
// call comes back as HTML and fails at JSON.parse with a confusing message.
app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API endpoint' }));

// Fallback: serve the frontend for any non-API route (SPA style)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

async function start() {
  // Schema changes are applied deliberately via `npm run migrate`, not on boot:
  // a server that silently migrates is a server that can silently migrate the
  // wrong database.
  const todo = await pending();
  if (todo.length) {
    console.error(
      `Database is behind by ${todo.length} migration(s): ${todo.join(', ')}\n` +
      'Run `npm run migrate` first.'
    );
    process.exit(1);
  }

  storage.warnIfMisconfigured();
  app.listen(PORT, () => console.log(`Mise en Place running on http://localhost:${PORT}`));
}

start().catch(err => {
  console.error('Failed to start server:', err.message);
  pool.end().finally(() => process.exit(1));
});
