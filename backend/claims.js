const { parse } = require('csv-parse/sync');

const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 2000;
const fields = ['subject', 'metric', 'period', 'value', 'unit'];

function normalize(text) {
  return text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

// Canonical decimal strings preserve precision and ignore display-only trailing zeros.
function decimal(value) {
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(value) || value.length > 40) return null;
  const [whole, fraction = ''] = value.split('.');
  const integer = BigInt(whole).toString();
  const tail = fraction.replace(/0+$/, '');
  const sign = whole.startsWith('-') && integer === '0' && tail ? '-' : '';
  return sign + integer + (tail ? '.' + tail : '');
}

function readClaims(bytes) {
  if (bytes.length > MAX_BYTES) throw new Error('Claim reports must be 1 MiB or smaller.');
  let rows;
  try {
    rows = parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      max_record_size: 2048,
      to: MAX_ROWS + 2,
    });
  } catch {
    throw new Error('Reports must be valid UTF-8 CSV with five columns per record.');
  }
  const headers = rows.shift()?.map(normalize);
  if (!headers || headers.length !== fields.length || !fields.every(field => headers.includes(field))) {
    throw new Error('Required CSV headers are subject, metric, period, value and unit.');
  }
  if (!rows.length || rows.length > MAX_ROWS) throw new Error('Reports must contain 1–2,000 claim rows.');
  const valueIndex = headers.indexOf('value');
  const claims = new Map();
  for (const [index, row] of rows.entries()) {
    const record = index + 2;
    const value = decimal(row[valueIndex].trim());
    const identity = fields.filter(field => field !== 'value').map(field => row[headers.indexOf(field)].trim());
    if (value === null || identity.some(text => !text || text.length > 160)) {
      throw new Error(`CSV record ${record} needs a decimal value and four labels of 1–160 characters.`);
    }
    const key = JSON.stringify(identity.map(normalize));
    if (claims.has(key)) throw new Error(`CSV record ${record} repeats a claim key in the same report.`);
    claims.set(key, { subject: identity[0], metric: identity[1], period: identity[2], unit: identity[3], value, record });
  }
  return claims;
}

function compareClaims(left, right) {
  const conflicts = [];
  let agreements = 0;
  let leftOnly = 0;
  for (const [key, claim] of left) {
    const other = right.get(key);
    if (!other) leftOnly++;
    else if (claim.value === other.value) agreements++;
    else conflicts.push({ left: claim, right: other });
  }
  return {
    conflicts,
    agreements,
    left_only: leftOnly,
    right_only: right.size - agreements - conflicts.length,
  };
}

module.exports = { MAX_BYTES, readClaims, compareClaims };
