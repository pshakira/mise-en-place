// Storage for photographed invoices.
//
// PRD M10 calls for object storage, and says local disk is unacceptable because
// Railway's filesystem is ephemeral. That remains true — but provisioning a
// Supabase Storage bucket needs an account, so this ships as an adapter with a
// local driver for development and a loud warning if it is used in production.
//
// Adding a driver means one more branch in put()/get() plus a bucket name in the
// environment; nothing outside this file knows which driver is active.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DRIVER = process.env.STORAGE_DRIVER || 'local';
const DIR = process.env.STORAGE_DIR || path.join(__dirname, '../../.storage');

const EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

// Keys are generated here, never supplied by a client, but get() is reachable
// from a URL parameter so the shape is still validated before touching the disk.
const KEY_PATTERN = /^[0-9]+-[a-f0-9]{12}\.(jpg|png|webp|gif)$/;

function warnIfMisconfigured() {
  if (DRIVER === 'local' && process.env.NODE_ENV === 'production') {
    console.warn(
      'WARNING: STORAGE_DRIVER=local in production. Invoice images will be lost ' +
      'on every redeploy. Configure object storage before relying on them.'
    );
  }
}

function isEnabled() {
  return DRIVER !== 'none';
}

async function put(buffer, mediaType) {
  if (DRIVER === 'none') return null;
  if (DRIVER !== 'local') {
    throw new Error(`Unknown STORAGE_DRIVER "${DRIVER}" (supported: local, none)`);
  }
  fs.mkdirSync(DIR, { recursive: true });
  const ext = EXTENSIONS[mediaType] || 'bin';
  const key = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(DIR, key), buffer);
  return key;
}

// Returns { buffer, mediaType } or null when the key is unknown or invalid.
function get(key) {
  if (DRIVER !== 'local' || !key || !KEY_PATTERN.test(key)) return null;
  const file = path.join(DIR, key);
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(key).slice(1);
  const mediaType =
    Object.keys(EXTENSIONS).find(m => EXTENSIONS[m] === ext) || 'application/octet-stream';
  return { buffer: fs.readFileSync(file), mediaType };
}

module.exports = { put, get, isEnabled, warnIfMisconfigured, EXTENSIONS };
