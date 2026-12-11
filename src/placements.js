// Image placement storage for the Studio. Uses Postgres when DATABASE_URL is set,
// otherwise a JSON file (note: Render's free disk resets on every deploy).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE = path.join(__dirname, '..', 'data', 'placements.json');
let pool = null;
if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
}
let cache = null;

async function init() {
  if (pool) {
    await pool.query('CREATE TABLE IF NOT EXISTS image_placements (id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT now())');
    const r = await pool.query("SELECT data FROM image_placements WHERE id = 'all'");
    cache = r.rows[0] ? r.rows[0].data : {};
  } else {
    try { cache = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { cache = {}; }
  }
}
function get() { return cache || {}; }
async function save(data) {
  cache = data;
  if (pool) await pool.query("INSERT INTO image_placements (id, data, updated_at) VALUES ('all', $1, now()) ON CONFLICT (id) DO UPDATE SET data = $1, updated_at = now()", [data]);
  else { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); }
}
function checkPassword(pw) {
  const real = process.env.STUDIO_PASSWORD;
  if (!real || typeof pw !== 'string') return false;
  const a = crypto.createHash('sha256').update(pw).digest();
  const b = crypto.createHash('sha256').update(real).digest();
  return crypto.timingSafeEqual(a, b);
}
function clean(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const [k, v] of Object.entries(input)) {
    if (typeof k !== 'string' || k.length > 200 || !v || typeof v !== 'object') continue;
    const num = (x, lo, hi, d) => (Number.isFinite(+x) ? Math.min(hi, Math.max(lo, +x)) : d);
    // x/y: offset as % of the frame; zoom: 1 = whole image fits the frame
    out[k] = { x: num(v.x, -150, 150, 0), y: num(v.y, -150, 150, 0), zoom: num(v.zoom, 0.1, 5, 1) };
  }
  return out;
}
module.exports = { init, get, save, checkPassword, clean, persistent: () => !!pool };
