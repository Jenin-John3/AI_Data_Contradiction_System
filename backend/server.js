const crypto = require('node:crypto');
const fs = require('node:fs');
const { openAsBlob } = fs;
const fsp = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const multer = require('multer');
const { db } = require('./database');
const { select, lookup, findDuplicates } = require('./duplicates');
const { readClaims, compareClaims, MAX_BYTES } = require('./claims');
const { demo, port, uploadDir, pythonService } = require('./config');

const app = express();
const hash = /^[a-f0-9]{64}$/i;
const maxUpload = 50 * 1024 * 1024;
const cookieName = 'ddas_session';
const sessionTtl = 8 * 60 * 60 * 1000;
const safeText = (value, limit) => typeof value === 'string' && value.trim().length <= limit ? value.trim() : '';
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const adminPassword = process.env.DDAS_ADMIN_PASSWORD || crypto.randomBytes(18).toString('base64url');
const memberPassword = process.env.DDAS_MEMBER_PASSWORD || crypto.randomBytes(18).toString('base64url');
const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/api' };
const sessions = new Map();
const publicUser = db.prepare('SELECT id, name, email, role, department FROM users WHERE id = ?');
const account = db.prepare('SELECT id FROM users WHERE email = ?');
const addAccount = db.prepare('INSERT OR IGNORE INTO users (name, email, role, department) VALUES (?, ?, ?, ?)');

addAccount.run('Registry Admin', 'admin@institute.edu', 'admin', 'IT');
addAccount.run('Registry Analyst', 'analyst@institute.edu', 'user', 'Research');

const localAddress = /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/i;
app.use((req, res, next) => {
  const host = req.get('host');
  if (!localAddress.test(host)) return res.status(403).json({ error: 'Use the localhost address.' });
  const origin = req.get('origin');
  if (origin && origin !== 'http://' + host) {
    return res.status(403).json({ error: 'Cross-origin requests are blocked.' });
  }
  next();
});
app.use(helmet({
  strictTransportSecurity: false,
  contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': null } },
}));
app.use('/api', express.json({ limit: '16kb' }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function sessionToken(req) {
  return req.get('cookie')?.match(/(?:^|;\s*)ddas_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function authenticate(req, res, next) {
  const session = sessions.get(sessionToken(req));
  if (!session || session.expires <= Date.now()) {
    return res.status(401).json({ error: 'Sign in to continue.' });
  }
  req.user = publicUser.get(session.userId);
  if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
  next();
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', demo }));
app.post('/api/auth/login', rateLimit({
  limit: 30,
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again later.' },
}), (req, res) => {
  const { role, password } = req.body || {};
  if (!['admin', 'user'].includes(role)) return res.status(400).json({ error: 'Choose an account.' });
  const expected = role === 'admin' ? adminPassword : memberPassword;
  if (!(demo && role === 'user') && (typeof password !== 'string'
    || !crypto.timingSafeEqual(Buffer.from(sha256(password), 'hex'), Buffer.from(sha256(expected), 'hex')))) {
    return res.status(401).json({ error: 'Incorrect password.' });
  }
  const email = role === 'admin' ? 'admin@institute.edu' : 'analyst@institute.edu';
  const user = publicUser.get(account.get(email).id);
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (session.expires <= now) sessions.delete(token);
  }
  sessions.delete(sessionToken(req));
  if (sessions.size >= 1000) return res.status(503).json({ error: 'Session capacity reached.' });
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId: user.id, expires: now + sessionTtl });
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionTtl }).json({ user });
});
app.post('/api/auth/logout', (req, res) => {
  sessions.delete(sessionToken(req));
  res.clearCookie(cookieName, cookieOptions).sendStatus(204);
});

app.use('/api', authenticate);
app.get('/api/auth/session', (req, res) => res.json({ user: req.user }));

function storedFilename(dataset) {
  return dataset.storage_path.match(/^\/uploads\/([a-z0-9][a-z0-9_.-]*)$/i)?.[1];
}

function storedPath(dataset) {
  const filename = storedFilename(dataset);
  return filename && path.join(uploadDir, filename);
}

function hasFile(dataset) {
  const file = storedPath(dataset);
  return Boolean(file && fs.statSync(file, { throwIfNoEntry: false })?.isFile());
}

function view(dataset) {
  const { storage_path: _path, sha256_hash: _hash, ...metadata } = dataset;
  return { ...metadata, has_file: hasFile(dataset) };
}

function validId(value) {
  return (typeof value === 'number' || typeof value === 'string')
    && /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

app.get('/api/datasets', (req, res) => {
  const { search, department, date_from, date_to, owner_id } = req.query;
  const filters = [];
  const params = [];
  if (search) {
    const term = safeText(search, 160);
    if (!term) return res.status(400).json({ error: 'Search is limited to 160 characters.' });
    filters.push("(instr(lower(d.name), lower(?)) OR instr(lower(coalesce(d.description, '')), lower(?)))");
    params.push(term, term);
  }
  if (department) {
    if (!safeText(department, 120)) return res.status(400).json({ error: 'Invalid department.' });
    filters.push('d.department = ?');
    params.push(department);
  }
  if (owner_id) {
    if (!validId(owner_id)) return res.status(400).json({ error: 'Invalid owner.' });
    filters.push('d.owner_id = ?');
    params.push(Number(owner_id));
  }
  for (const [date, clause, suffix] of [
    [date_from, 'd.created_at >= ?', ''],
    [date_to, 'd.created_at <= ?', ' 23:59:59'],
  ]) {
    if (!date) continue;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Dates must use YYYY-MM-DD.' });
    }
    filters.push(clause);
    params.push(date + suffix);
  }
  const where = filters.length ? ' WHERE ' + filters.join(' AND ') : '';
  const datasets = db.prepare(select + where + ' ORDER BY d.created_at DESC, d.id DESC').all(...params);
  const departments = db.prepare('SELECT DISTINCT department FROM datasets ORDER BY department').all()
    .map(({ department }) => department);
  res.json({ datasets: datasets.map(view), departments });
});

app.get('/api/datasets/:id', (req, res) => {
  const dataset = validId(req.params.id) && lookup.get(Number(req.params.id));
  if (!dataset) return res.status(404).json({ error: 'Dataset not found.' });
  res.json({ dataset: view(dataset) });
});

fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, _file, callback) => callback(null, crypto.randomUUID()),
  }),
  limits: { fileSize: maxUpload, files: 1, fields: 2, parts: 4, fieldSize: 4096 },
});

async function computeHash(file) {
  if (pythonService) {
    try {
      const url = new URL('/hash', pythonService);
      if (url.origin !== 'http://127.0.0.1:5001' && url.origin !== 'http://localhost:5001') throw new Error('Invalid hash service address');
      const form = new FormData();
      form.append('file', await openAsBlob(file), 'dataset');
      const response = await fetch(url, {
        method: 'POST', body: form, signal: AbortSignal.timeout(3000), redirect: 'error',
      });
      if (response.ok) {
        const { sha256: digest } = await response.json();
        if (typeof digest === 'string' && hash.test(digest)) return digest.toLowerCase();
      }
    } catch {
      console.warn('Optional hash service unavailable. Hashing locally.');
    }
  }
  const digest = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}

app.post('/api/datasets', upload.single('file'), async (req, res) => {
  const name = safeText(req.body?.name, 160);
  const description = safeText(req.body?.description, 1000);
  const file = req.file;
  if (!name || !file || (req.body.description && !description)) {
    if (file) await fsp.rm(file.path, { force: true });
    return res.status(400).json({ error: 'Provide a name (up to 160 characters), a file, and an optional description (up to 1,000 characters).' });
  }
  let saved = false;
  try {
    const extension = path.extname(file.originalname).slice(1).toLowerCase();
    const type = /^[a-z0-9]{1,10}$/.test(extension) ? extension : 'bin';
    const digest = await computeHash(file.path);
    const result = db.prepare('INSERT INTO datasets (name, description, size_bytes, file_type, sha256_hash, owner_id, department, storage_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(name, description, file.size, type, digest, req.user.id, req.user.department, '/uploads/' + file.filename);
    saved = true;
    const dataset = lookup.get(result.lastInsertRowid);
    res.status(201).json({ dataset: view(dataset), existing_files: findDuplicates(dataset) });
  } finally {
    if (!saved) await fsp.rm(file.path, { force: true });
  }
});

app.post('/api/check-duplicate', (req, res) => {
  const { dataset_id, name, size_bytes, sha256_hash } = req.body || {};
  let dataset;
  if (dataset_id !== undefined) {
    dataset = validId(dataset_id) && lookup.get(Number(dataset_id));
    if (!dataset) return res.status(404).json({ error: 'Dataset not found.' });
  } else {
    const label = safeText(name, 160);
    if (!label || !Number.isSafeInteger(size_bytes) || size_bytes < 0
      || (sha256_hash !== undefined && (typeof sha256_hash !== 'string' || !hash.test(sha256_hash)))) {
      return res.status(400).json({ error: 'Supply a name, size in bytes, and an optional SHA-256 digest.' });
    }
    dataset = { name: label, size_bytes, sha256_hash: sha256_hash?.toLowerCase() };
  }
  const existing = findDuplicates(dataset);
  res.json({
    is_duplicate: existing.length > 0,
    existing_files: existing.map(match => ({ ...match, has_file: hasFile(lookup.get(match.id)) })),
  });
});

app.post('/api/compare', async (req, res) => {
  const ids = [req.body?.left_id, req.body?.right_id];
  if (!ids.every(validId) || Number(ids[0]) === Number(ids[1])) {
    return res.status(400).json({ error: 'Select two different CSV reports.' });
  }
  const datasets = ids.map(id => lookup.get(Number(id)));
  if (datasets.some(row => !row || !hasFile(row))) {
    return res.status(404).json({ error: 'A selected report file is unavailable.' });
  }
  if (datasets.some(row => row.file_type !== 'csv' || row.size_bytes > MAX_BYTES)) {
    return res.status(422).json({ error: 'Select two CSV reports of up to 1 MiB each.' });
  }
  const reports = await Promise.all(datasets.map(row => fsp.readFile(storedPath(row))));
  const claims = [];
  for (const [i, report] of reports.entries()) {
    try {
      claims.push(readClaims(report));
    } catch (error) {
      return res.status(422).json({ error: datasets[i].name + ' — ' + error.message });
    }
  }
  res.json(compareClaims(...claims));
});

app.post('/api/downloads', (req, res, next) => {
  const { dataset_id, existing_id, reason } = req.body || {};
  const dataset = validId(dataset_id) && lookup.get(Number(dataset_id));
  if (!dataset) return res.status(404).json({ error: 'Dataset not found.' });
  const duplicates = findDuplicates(dataset);
  const useExisting = existing_id !== undefined;
  if (useExisting && (!validId(existing_id) || !duplicates.some(row => row.id === Number(existing_id)))) {
    return res.status(400).json({ error: 'Select one of the suggested copies.' });
  }
  const selected = useExisting ? lookup.get(Number(existing_id)) : dataset;
  const explanation = duplicates.length && !useExisting ? safeText(reason, 500) : null;
  if (explanation === '') return res.status(400).json({ error: 'Give a reason of up to 500 characters.' });
  if (!hasFile(selected)) return res.status(404).json({ error: 'The dataset is registered, but its file is unavailable.' });
  const stem = selected.name.replace(/[^\p{L}\p{N} ._-]/gu, '_').trim().slice(0, 80);
  const extension = /^[a-z0-9]{1,10}$/.test(selected.file_type) ? selected.file_type : 'bin';
  const filename = stem.toLowerCase().endsWith('.' + extension) ? stem : (stem || 'dataset') + '.' + extension;
  const action = useExisting ? 'USED_EXISTING' : duplicates.length ? 'PROCEEDED_ANYWAY' : 'DOWNLOADED';
  res.set('Content-Type', 'application/octet-stream');
  res.download(storedFilename(selected), filename, { root: uploadDir, acceptRanges: false }, error => {
    if (error) {
      if (res.headersSent) res.destroy(error);
      else next(error);
      return;
    }
    try {
      db.prepare('INSERT INTO download_logs (user_id, dataset_id, is_duplicate, suggested_dataset_ids, action_taken, reason, selected_dataset_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(req.user.id, dataset.id, Number(duplicates.length > 0), JSON.stringify(duplicates.map(row => row.id)),
          action, explanation, selected.id);
    } catch (logError) {
      console.error('Download audit write failed:', logError.message);
    }
  });
});

app.get('/api/stats', adminOnly, (_req, res) => {
  res.json({
    total_datasets: db.prepare('SELECT COUNT(*) AS count FROM datasets').get().count,
    ...db.prepare(`SELECT COUNT(*) AS total_downloads,
      COUNT(CASE WHEN dl.is_duplicate = 1 THEN 1 END) AS duplicate_alerts,
      COUNT(CASE WHEN dl.action_taken = 'USED_EXISTING' THEN 1 END) AS used_existing,
      COALESCE(SUM(CASE WHEN dl.action_taken = 'USED_EXISTING' THEN d.size_bytes ELSE 0 END), 0) AS storage_saved_bytes
      FROM download_logs dl JOIN datasets d ON d.id = dl.dataset_id`).get(),
  });
});

app.get('/api/downloads', adminOnly, (_req, res) => {
  const logs = db.prepare(`SELECT dl.*, u.name AS user_name, d.name AS dataset_name, s.name AS selected_dataset_name
    FROM download_logs dl JOIN users u ON u.id = dl.user_id JOIN datasets d ON d.id = dl.dataset_id
    LEFT JOIN datasets s ON s.id = dl.selected_dataset_id
    ORDER BY dl.requested_at DESC, dl.id DESC LIMIT 100`).all();
  res.json({ logs });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
const dist = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(dist));
app.get('/', (_req, res) => res.status(503).send('Build the frontend with npm --prefix frontend run build.'));
app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.code === 'LIMIT_FILE_SIZE' || err.status === 413 ? 413
    : err instanceof multer.MulterError || err.status === 400 ? 400
    : err.status === 404 ? 404 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: {
    400: 'Invalid request or upload fields.',
    404: 'File unavailable.',
    413: 'Request exceeds the size limit (50 MiB for files).',
    500: 'The server could not complete the request.',
  }[status] });
});

const server = app.listen(port, '127.0.0.1', () => {
  console.log('DDAS listening at http://127.0.0.1:' + server.address().port);
  if (!process.env.DDAS_ADMIN_PASSWORD) console.log('Admin password for this run: ' + adminPassword);
  if (!demo && !process.env.DDAS_MEMBER_PASSWORD) console.log('Analyst password for this run: ' + memberPassword);
});
