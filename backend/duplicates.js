const { db } = require('./database');

const select = 'SELECT d.*, u.name AS owner_name FROM datasets d JOIN users u ON d.owner_id = u.id';
const lookup = db.prepare(`${select} WHERE d.id = ?`);
const byHash = db.prepare(`${select} WHERE d.sha256_hash = ? AND d.id != ? ORDER BY d.is_official_copy DESC, d.id LIMIT 5`);
const bySize = db.prepare(`${select} WHERE d.size_bytes BETWEEN ? AND ? AND d.id != ? AND d.sha256_hash != ?`);

function nameSimilarity(first, second) {
  const normalize = value => Array.from(value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const a = normalize(first);
  const b = normalize(second.slice(0, 160));
  if (!a.length || !b.length) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (const [i, left] of a.entries()) {
    const row = [i + 1];
    for (const [j, right] of b.entries()) {
      row.push(Math.min(previous[j + 1] + 1, row[j] + 1, previous[j] + Number(left !== right)));
    }
    previous = row;
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length);
}

function findDuplicates(dataset) {
  const { id = 0, name, size_bytes: size, sha256_hash: hash = '' } = dataset;
  const exact = hash ? byHash.all(hash, id).map(row => ({ row, score: 1, type: 'exact_hash' })) : [];
  const similar = exact.length < 5
    ? bySize.all(Math.ceil(size * 0.95), Math.floor(size * 1.05), id, hash)
      .map(row => ({ row, score: nameSimilarity(name.slice(0, 160), row.name), type: 'name_size_match' }))
      .filter(({ score }) => score >= 0.75)
      .sort((a, b) => b.score - a.score || Number(b.row.is_official_copy) - Number(a.row.is_official_copy) || a.row.id - b.row.id)
    : [];
  return [...exact, ...similar].slice(0, 5).map(({ row, score, type }) => ({
    id: row.id,
    name: row.name,
    owner: row.owner_name,
    department: row.department,
    similarity_score: Math.round(score * 100) / 100,
    match_type: type,
  }));
}

module.exports = { select, lookup, findDuplicates };
