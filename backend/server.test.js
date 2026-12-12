const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');
const { readClaims, compareClaims } = require('./claims');

const fixtures = path.join(__dirname, '..', 'demo');

test('claim comparison preserves decimal precision and disambiguates units', () => {
  const report = row => readClaims(Buffer.from('subject,metric,period,value,unit\n' + row + '\n'));
  const left = report('Ward,Count,Q2,9007199254740992,people');
  const right = report(' ward ,count,q2,9007199254740993,People');
  assert.equal(compareClaims(left, right).conflicts.length, 1);
  assert.equal(compareClaims(left, report('Ward,Count,Q2,9007199254740992.0,people')).agreements, 1);
  assert.equal(compareClaims(left, report('Ward,Count,Q2,9007199254740992,households')).left_only, 1);
  assert.throws(() => report('Ward,Count,Q2,1,people\nWard,Count,Q2,2,People'), /repeats a claim/);
  assert.throws(() => report('Ward,Count,Q2,1\nWard,Count,Q2,2,People'), /valid UTF-8 CSV/);
  assert.throws(() => report(Array.from({ length: 2001 }, (_, index) => index + ',Count,Q2,1,people').join('\n')), /2,000/);
});

test('local workspace enforces roles and serves audited file transfers', { timeout: 20_000 }, async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddas-test-'));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: __dirname,
    env: {
      ...process.env,
      DDAS_DEMO: '0',
      PORT: '0',
      DB_PATH: path.join(dir, 'test.db'),
      UPLOAD_DIR: path.join(dir, '.uploads'),
      DDAS_MEMBER_PASSWORD: 'test-analyst-only',
      DDAS_ADMIN_PASSWORD: 'test-admin-only',
      PYTHON_HASH_SERVICE: '',
    },
  });
  const exited = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null) child.kill();
    await exited;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const url = await new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => {
      stdout += chunk;
      const address = stdout.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (address) resolve(address);
    });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', reject);
    child.once('exit', status => reject(new Error('Backend exited with code ' + status + ': ' + stderr)));
  });

  const request = (endpoint, options) => fetch(url + endpoint, options);
  const post = (body, cookie, extra) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...extra },
    body: JSON.stringify(body),
  });
  const login = async (role, password) => {
    const response = await request('/api/auth/login', post({ role, password }, null, { Origin: url }));
    assert.equal(response.status, 200, await response.text());
    const header = response.headers.get('set-cookie');
    assert.match(header, /HttpOnly; SameSite=Strict/);
    return header.split(';')[0];
  };
  assert.equal((await request('/api/datasets')).status, 401);
  assert.equal((await request('/api/auth/login', post({ role: 'admin', password: 'wrong' }))).status, 401);
  assert.equal((await request('/api/auth/login', post({ role: 'admin', password: 'test-admin-only' }, null, {
    Origin: 'https://example.test',
  }))).status, 403);
  const analyst = await login('user', 'test-analyst-only');
  const admin = await login('admin', 'test-admin-only');
  const headers = { Cookie: analyst };
  assert.equal((await request('/api/stats', { headers })).status, 403);

  async function upload(name, filename, bytes, cookie = analyst) {
    const body = new FormData();
    body.set('name', name);
    body.set('file', new Blob([bytes]), filename);
    return request('/api/datasets', { method: 'POST', headers: { Cookie: cookie }, body });
  }

  const city = await fs.readFile(path.join(fixtures, 'city.csv'));
  const regional = await fs.readFile(path.join(fixtures, 'regional.csv'));
  assert.equal((await upload('Auth required', 'city.csv', city, '')).status, 401);
  assert.equal((await upload('', 'invalid.csv', city)).status, 400);
  assert.deepEqual(await fs.readdir(path.join(dir, '.uploads')), []);

  const register = async (name, bytes) => {
    const response = await upload(name, 'report.csv', bytes);
    assert.equal(response.status, 201);
    return (await response.json()).dataset;
  };
  const a = await register('City report', city);
  const b = await register('Regional report', regional);
  assert.equal(a.storage_path, undefined);
  const self = await request('/api/check-duplicate', post({ dataset_id: a.id }, analyst));
  assert.equal((await self.json()).is_duplicate, false);

  const comparison = await request('/api/compare', post({ left_id: a.id, right_id: b.id }, analyst));
  assert.equal(comparison.status, 200);
  const result = await comparison.json();
  assert.deepEqual([result.conflicts.length, result.agreements, result.left_only, result.right_only], [1, 1, 1, 1]);
  assert.equal(result.conflicts[0].left.value, '1200');
  assert.equal(result.conflicts[0].right.value, '1450');
  assert.equal(result.conflicts[0].left.record, 2);

  const copy = await register('City report archived', city);
  const warning = await request('/api/check-duplicate', post({ dataset_id: copy.id }, analyst));
  assert.deepEqual((await warning.json()).existing_files.map(item => [item.id, item.match_type]), [[a.id, 'exact_hash']]);
  assert.equal((await request('/uploads/report.csv', { headers })).status, 404);
  assert.equal((await request('/api/downloads', post({ dataset_id: copy.id, existing_id: b.id }, analyst))).status, 400);
  assert.equal((await request('/api/downloads', post({ dataset_id: copy.id }, analyst))).status, 400);
  let response = await request('/api/downloads', post({ dataset_id: copy.id, existing_id: a.id }, analyst));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /^attachment;/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), city);
  response = await request('/api/downloads', post({ dataset_id: copy.id, reason: 'Compare archived filename.' }, analyst));
  assert.equal(response.status, 200);
  await response.arrayBuffer();

  const audit = await request('/api/downloads', { headers: { Cookie: admin } });
  const { logs } = await audit.json();
  assert.equal(logs.length, 2);
  assert.equal(logs[0].action_taken, 'PROCEEDED_ANYWAY');
  assert.equal(logs[0].reason, 'Compare archived filename.');
  assert.equal(logs[1].action_taken, 'USED_EXISTING');
  assert.equal(logs[1].user_id, a.owner_id);
  assert.equal(logs[1].selected_dataset_id, a.id);

  assert.equal((await request('/api/auth/logout', { method: 'POST', headers })).status, 204);
  assert.equal((await request('/api/datasets', { headers })).status, 401);
});
