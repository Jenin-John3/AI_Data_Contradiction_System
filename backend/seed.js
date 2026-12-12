const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { demo, uploadDir } = require('./config');

if (!demo) {
  console.error('Demo seeding requires DDAS_DEMO=1. The regular database was not opened.');
  process.exit(1);
}

const { db, writeTransaction } = require('./database');
const fixtures = [
  ['City Water Bulletin', 'Monthly population and service figures from the city office.', 'City Office', 'report-city.csv', 'city.csv', 1],
  ['Regional Water Report', 'Regional summary of the same reporting period.', 'Regional Office', 'report-regional.csv', 'regional.csv', 0],
  ['City Water Bulletin (archive copy)', 'Archived copy of the City Water Bulletin.', 'Public Archive', 'report-archive.csv', 'city.csv', 0],
];

fs.mkdirSync(uploadDir, { recursive: true });
const find = db.prepare('SELECT id FROM datasets WHERE storage_path = ?');
const insertUser = db.prepare("INSERT OR IGNORE INTO users (name, email, department, role) VALUES (?, ?, ?, 'user')");
const user = db.prepare('SELECT id FROM users WHERE email = ?');
const insertDataset = db.prepare('INSERT INTO datasets (name, description, size_bytes, file_type, sha256_hash, owner_id, department, storage_path, is_official_copy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');

writeTransaction(() => {
  for (const [name, description, department, filename, fixture, official] of fixtures) {
    const bytes = fs.readFileSync(path.join(__dirname, '..', 'demo', fixture));
    fs.writeFileSync(path.join(uploadDir, filename), bytes);
    const relativePath = '/uploads/' + filename;
    if (find.get(relativePath)) continue;
    const email = filename + '@example.test';
    insertUser.run(department, email, department);
    insertDataset.run(name, description, bytes.length, 'csv', crypto.createHash('sha256').update(bytes).digest('hex'),
      user.get(email).id, department, relativePath, official);
  }
});
db.close();
console.log('Three synthetic demo reports are ready.');
