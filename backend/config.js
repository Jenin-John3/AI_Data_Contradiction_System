const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const demo = process.env.DDAS_DEMO === '1';
const demoDir = path.resolve(__dirname, '..', '.ddas-demo');
const resolveFromBackend = (value) => path.resolve(__dirname, value);

module.exports = {
  demo,
  port: Number(process.env.PORT || 5000),
  dbPath: demo ? path.join(demoDir, 'registry.db') : resolveFromBackend(process.env.DB_PATH || 'ddas.db'),
  uploadDir: demo ? path.join(demoDir, 'uploads') : resolveFromBackend(process.env.UPLOAD_DIR || 'uploads'),
  pythonService: demo ? '' : process.env.PYTHON_HASH_SERVICE,
};
