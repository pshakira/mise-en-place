// Invoice photo -> structured draft (PRD M9).
//
// Nothing here writes to the database. Extraction returns a draft that the user
// reviews and confirms in the UI, because an OCR error in a unit price would
// flow into food cost, margin, and eventually onto a printed label.

const { badRequest } = require('./http');

// The CJS build of the SDK has moved between `module.exports` and
// `exports.default` across versions; accept either.
let AnthropicCtor = null;
function loadSdk() {
  if (AnthropicCtor) return AnthropicCtor;
  const mod = require('@anthropic-ai/sdk');
  AnthropicCtor = mod.default || mod;
  return AnthropicCtor;
}

let client = null;
function getClient() {
  if (client) return client;
  const Anthropic = loadSdk();
  client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  return client;
}

const SUPPORTED_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// Structured outputs. Every field is required and non-nullable — unknown values
// come back as "" or 0 — because the schema dialect supported by the API does
// not include the constraint keywords that would express "optional but typed",
// and a predictable empty value is easier to review than a missing key.
const INVOICE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'invoice_number',
    'supplier_name',
    'invoice_date',
    'due_date',
    'currency',
    'total',
    'lines',
  ],
  properties: {
    invoice_number: { type: 'string', description: 'Invoice number, or "" if not printed.' },
    supplier_name: { type: 'string', description: 'Supplier/distributor name as printed.' },
    invoice_date: { type: 'string', description: 'Invoice date as YYYY-MM-DD, or "".' },
    due_date: { type: 'string', description: 'Payment due date as YYYY-MM-DD, or "".' },
    currency: { type: 'string', description: 'ISO currency code, e.g. EUR. "" if unclear.' },
    total: { type: 'number', description: 'Grand total including tax. 0 if unreadable.' },
    lines: {
      type: 'array',
      description: 'One entry per line item on the invoice.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['description', 'quantity', 'unit', 'unit_price', 'line_total'],
        properties: {
          description: { type: 'string', description: 'Product description as printed.' },
          quantity: { type: 'number', description: 'Quantity in the unit below.' },
          unit: { type: 'string', description: 'Purchase unit as printed, e.g. kg, cx, un.' },
          unit_price: { type: 'number', description: 'Price per unit before tax.' },
          line_total: { type: 'number', description: 'Line total as printed.' },
        },
      },
    },
  },
};

const SYSTEM_PROMPT = `You transcribe photographed supplier invoices for a restaurant's back office.

Transcribe only what is printed on the document. Rules:
- Never infer, correct, or complete a value you cannot read. Use "" for unreadable text and 0 for unreadable numbers.
- Keep the supplier's own product descriptions and unit abbreviations verbatim; do not translate or normalise them.
- Read decimal separators carefully: many invoices use a comma. Report every number as a plain decimal (1234.56).
- unit_price is the price per unit before tax. If only a line total and quantity are printed, report the line total and leave unit_price at 0 rather than dividing.
- Include every line item, including delivery charges and deposits.

A person reviews your output before it is saved, so an honest gap is more useful than a confident guess.`;

function assertMediaType(mediaType) {
  if (!SUPPORTED_MEDIA_TYPES.includes(mediaType)) {
    throw badRequest(
      `Unsupported image type "${mediaType}". Supported: ${SUPPORTED_MEDIA_TYPES.join(', ')}.`
    );
  }
}

function isConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

// base64Data: the image payload without a data: URI prefix.
async function extractInvoice(base64Data, mediaType) {
  assertMediaType(mediaType);

  const response = await getClient().messages.create({
    model: 'claude-opus-5',
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    output_config: { format: { type: 'json_schema', schema: INVOICE_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64Data } },
          { type: 'text', text: 'Transcribe this invoice.' },
        ],
      },
    ],
  });

  // Check before reading content: a refusal returns HTTP 200 with content that
  // is empty or partial, so indexing content[0] would throw or lie.
  if (response.stop_reason === 'refusal') {
    throw badRequest(
      'Extraction was declined for this image. Enter the invoice manually.'
    );
  }

  const text = response.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('');

  if (!text.trim()) {
    throw badRequest(
      response.stop_reason === 'max_tokens'
        ? 'The invoice was too long to transcribe in one pass. Photograph it in sections.'
        : 'Nothing could be read from that image.'
    );
  }

  let draft;
  try {
    draft = JSON.parse(text);
  } catch (err) {
    throw badRequest('Extraction returned unreadable output. Try a sharper photo.');
  }

  return { draft, usage: response.usage };
}

module.exports = { extractInvoice, isConfigured, SUPPORTED_MEDIA_TYPES, INVOICE_SCHEMA };
