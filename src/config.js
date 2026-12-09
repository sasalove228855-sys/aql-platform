const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT_DIR = path.join(__dirname, '..');

// Lightweight .env loader (zero external dependencies)
function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

const RESOLVED_DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(ROOT_DIR, 'data', 'aql.db');

const RESOLVED_UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(ROOT_DIR, 'uploads');

function resolveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 24) {
    return process.env.JWT_SECRET.trim();
  }

  // Persist an auto-generated cryptographic secret alongside DB_PATH (e.g. Railway Volume)
  const dataDir = path.dirname(RESOLVED_DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const secretFile = path.join(dataDir, '.jwt_secret');
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }

  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'production',
  isProduction: (process.env.NODE_ENV || 'production') === 'production',
  demoMode: String(process.env.DEMO_MODE || 'false').toLowerCase() === 'true',
  seedDemoData: String(process.env.SEED_DEMO_DATA || 'true').toLowerCase() !== 'false',
  trustProxy: String(process.env.TRUST_PROXY || 'true').toLowerCase() === 'true',
  jwtSecret: resolveJwtSecret(),
  jwtTtlSeconds: Number(process.env.JWT_TTL_SECONDS) || 60 * 60 * 24 * 7,
  defaultMaxDevices: Math.max(1, Number(process.env.MAX_STUDENT_DEVICES) || 1),
  corsOrigin: process.env.CORS_ORIGIN || '',
  dbPath: RESOLVED_DB_PATH,
  uploadsDir: RESOLVED_UPLOADS_DIR,
};

module.exports = config;
