const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { dbPath } = require('./config');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath, { timeout: 5000 });
db.exec('PRAGMA journal_mode = WAL');
db.exec(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));

function writeTransaction(write) {
  db.exec('BEGIN IMMEDIATE');
  try {
    write();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

writeTransaction(() => {
  const columns = db.prepare('PRAGMA table_info(download_logs)').all().map(({ name }) => name);
  if (!columns.includes('reason')) db.exec('ALTER TABLE download_logs ADD COLUMN reason TEXT');
  if (!columns.includes('selected_dataset_id')) {
    db.exec('ALTER TABLE download_logs ADD COLUMN selected_dataset_id INTEGER REFERENCES datasets(id)');
  }
});

module.exports = { db, writeTransaction };
