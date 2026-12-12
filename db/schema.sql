-- SIH 2024 - Data Download Duplication Alert System (DDAS)
-- Database Schema (SQLite compatible)

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    department TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Datasets table
CREATE TABLE IF NOT EXISTS datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    size_bytes INTEGER NOT NULL,
    file_type TEXT NOT NULL,
    sha256_hash TEXT NOT NULL,
    owner_id INTEGER NOT NULL,
    department TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    is_official_copy INTEGER DEFAULT 0,
    tags TEXT DEFAULT '',
    FOREIGN KEY (owner_id) REFERENCES users(id)
);

-- Download logs table
CREATE TABLE IF NOT EXISTS download_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    dataset_id INTEGER NOT NULL,
    requested_at TEXT NOT NULL DEFAULT (datetime('now')),
    is_duplicate INTEGER DEFAULT 0,
    suggested_dataset_ids TEXT DEFAULT '[]',
    action_taken TEXT DEFAULT 'PROCEEDED_ANYWAY',
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (dataset_id) REFERENCES datasets(id)
);

-- Indexes for faster lookups
CREATE INDEX IF NOT EXISTS idx_datasets_hash ON datasets(sha256_hash);
CREATE INDEX IF NOT EXISTS idx_datasets_size ON datasets(size_bytes);
CREATE INDEX IF NOT EXISTS idx_datasets_name ON datasets(name);
CREATE INDEX IF NOT EXISTS idx_datasets_department ON datasets(department);
CREATE INDEX IF NOT EXISTS idx_datasets_owner ON datasets(owner_id);
CREATE INDEX IF NOT EXISTS idx_downloads_user ON download_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_downloads_dataset ON download_logs(dataset_id);
