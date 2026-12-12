const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { dbPath } = require('./config');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));

db.transaction(() => {
  const columns = db.pragma('table_info(download_logs)').map(({ name }) => name);
  if (!columns.includes('reason')) db.exec('ALTER TABLE download_logs ADD COLUMN reason TEXT');
  if (!columns.includes('selected_dataset_id')) {
    db.exec('ALTER TABLE download_logs ADD COLUMN selected_dataset_id INTEGER REFERENCES datasets(id)');
  }
}).immediate();

module.exports = db;
