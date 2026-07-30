// Maps Postgres constraint violations onto HTTP responses, so the UI can show
// "that supplier already exists" instead of a generic 500.

const PG_MESSAGES = {
  '23505': { status: 409, message: 'That record already exists.' },
  '23503': { status: 409, message: 'Another record still references this one.' },
  '23514': { status: 400, message: 'Value out of range for this field.' },
  '22P02': { status: 400, message: 'Malformed value.' },
};

function sendError(res, err, context = {}) {
  const mapped = PG_MESSAGES[err.code];
  if (mapped) {
    return res.status(mapped.status).json({
      error: context[err.code] || mapped.message,
      detail: err.detail || err.message,
    });
  }
  if (err.status && err.expose) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  return res.status(500).json({ error: err.message });
}

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  err.expose = true;
  return err;
}

function conflict(message) {
  const err = new Error(message);
  err.status = 409;
  err.expose = true;
  return err;
}

module.exports = { sendError, badRequest, conflict };
