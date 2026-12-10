const fs = require('fs');
const path = require('path');
const config = require('../config');

const PROJECT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(PROJECT_DIR, 'data');
const MIGRATION_FILE = path.join(PROJECT_DIR, 'migrations', '001_bot_state.sql');
const STATIC_STATE_FILES = new Set(['autoroles.json']);
const LEGACY_FILES = new Set([
  '4dado.json',
  'anubis.json',
  'astro.json',
  'conteo.json',
  'dias.json',
  'hormonas.json',
  'miembros.json',
  'produccion.json',
  'quilombo.json',
  'resumenes.json',
  'stock.json',
  'tweets.json',
  'verificaciones-log.json',
  'verificaciones.json'
]);

let pool = null;
let stateCache = new Map();
let pendingWrites = Promise.resolve();
let lastWriteError = null;

// carpeta de estado para hosting con redeploy: los JSON viven fuera del build
// si hay un mount/volume persistente (ej. STATE_DIR=/data)
function stateDir() {
  const env = config.stateDir;
  if (env) {
    fs.mkdirSync(env, { recursive: true });
    return env;
  }
  return DATA_DIR;
}

function repoDataDir() {
  return DATA_DIR;
}

function readLocalState(filename, dir, tag) {
  const dirs = dir === DATA_DIR ? [dir, PROJECT_DIR] : [dir];
  for (const sourceDir of dirs) {
    for (const suffix of ['', '.tmp']) {
      const file = path.join(sourceDir, `${filename}${suffix}`);
      try {
        return { found: true, value: JSON.parse(fs.readFileSync(file, 'utf8')) };
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        console.error(`${tag} ⚠️ ${path.basename(file)} ilegible: ${err.message}`);
      }
    }
  }

  return { found: false };
}

function localStateFiles(dir) {
  const files = new Set();

  try {
    for (const entry of fs.readdirSync(dir)) {
      const filename = entry.endsWith('.json.tmp')
        ? entry.slice(0, -4)
        : entry;
      if (filename.endsWith('.json') && !STATIC_STATE_FILES.has(filename)) {
        files.add(filename);
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  if (dir === DATA_DIR) {
    for (const filename of LEGACY_FILES) {
      if (
        fs.existsSync(path.join(PROJECT_DIR, filename)) ||
        fs.existsSync(path.join(PROJECT_DIR, `${filename}.tmp`))
      ) {
        files.add(filename);
      }
    }
  }

  return files;
}

function connectionStringForPool(connectionString) {
  const url = new URL(connectionString);
  const sslMode = url.searchParams.get('sslmode')?.toLowerCase();
  if (['prefer', 'require', 'verify-ca'].includes(sslMode)) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.toString();
}

async function initialize(options = {}) {
  if (pool) return true;

  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (!options.pool && !databaseUrl) {
    return false;
  }

  const database = options.pool ?? (() => {
    const { Pool } = require('pg');
    return new Pool({
      connectionString: connectionStringForPool(databaseUrl),
      max: 2
    });
  })();
  const dir = options.dataDir ?? stateDir();
  const tag = '💾 [store]';

  try {
    const migration = fs.readFileSync(MIGRATION_FILE, 'utf8');
    await database.query(migration);

    const existing = await database.query('SELECT key FROM bot_state');
    const keys = new Set(existing.rows.map((row) => row.key));
    let imported = 0;

    for (const filename of localStateFiles(dir)) {
      if (keys.has(filename)) continue;
      const local = readLocalState(filename, dir, tag);
      if (!local.found) continue;

      const value = JSON.stringify(local.value);
      await database.query(
        'INSERT INTO bot_state (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING',
        [filename, value]
      );
      keys.add(filename);
      imported++;
    }

    const result = await database.query('SELECT key, value FROM bot_state');
    stateCache = new Map(result.rows.map((row) => [row.key, row.value]));
    pool = database;
    pendingWrites = Promise.resolve();
    lastWriteError = null;
    console.log(
      `${tag} ✅ Neon conectado · ${stateCache.size} estados cargados${imported ? ` · ${imported} JSON importados` : ''}`
    );
    return true;
  } catch (err) {
    await database.end?.().catch(() => {});
    throw new Error(`no pude inicializar la persistencia de Neon: ${err.message}`);
  }
}

function saveToDatabase(filename, data, tag) {
  const serialized = JSON.stringify(data);
  if (serialized === undefined) {
    throw new TypeError('el estado no se puede serializar como JSON');
  }
  const snapshot = JSON.parse(serialized);
  stateCache.set(filename, snapshot);

  pendingWrites = pendingWrites
    .catch(() => {})
    .then(() =>
      pool.query(
        'INSERT INTO bot_state (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()',
        [filename, serialized]
      )
    )
    .then(() => {
      lastWriteError = null;
    })
    .catch((err) => {
      lastWriteError = err;
      console.error(`${tag} ⚠️ no pude persistir ${filename} en Neon: ${err.message}`);
    });

  return pendingWrites;
}

async function close() {
  if (!pool) return;

  const database = pool;
  await pendingWrites;
  const writeError = lastWriteError;
  pool = null;
  stateCache = new Map();
  pendingWrites = Promise.resolve();
  lastWriteError = null;

  try {
    await database.end();
  } finally {
    if (writeError) throw new Error(`falló la última escritura en Neon: ${writeError.message}`);
  }
}

function migrateLegacy(filename, dir) {
  if (dir !== DATA_DIR) return;

  for (const suffix of ['', '.tmp']) {
    const from = path.join(PROJECT_DIR, `${filename}${suffix}`);
    const to = path.join(dir, `${filename}${suffix}`);
    if (!fs.existsSync(from) || fs.existsSync(to)) continue;
    fs.renameSync(from, to);
  }
}

// escritura atómica: primero .tmp y rename; si el proceso muere a mitad de
// write, el principal queda intacto y el .tmp conserva lo último que corrió
function create(filename, tag, options = {}) {
  if (pool && !options.dir) {
    const FILE = `Neon:bot_state/${filename}`;

    function load(fallback) {
      if (!stateCache.has(filename)) return fallback;
      const value = stateCache.get(filename);
      return value === null ? fallback : structuredClone(value);
    }

    return {
      FILE,
      load,
      save(data) {
        return saveToDatabase(filename, data, tag);
      }
    };
  }

  const dir = options.dir ?? stateDir();
  fs.mkdirSync(dir, { recursive: true });
  migrateLegacy(filename, dir);

  const FILE = path.join(dir, filename);
  const TMP = `${FILE}.tmp`;

  function read(file) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.error(`${tag} ⚠️ ${path.basename(file)} ilegible: ${err.message}`);
      }
      return null;
    }
  }

  function load(fallback) {
    return read(FILE) ?? read(TMP) ?? fallback;
  }

  function save(data) {
    fs.writeFileSync(TMP, JSON.stringify(data, null, 2));
    fs.renameSync(TMP, FILE);
  }

  return { FILE, load, save };
}

module.exports = { create, repoDataDir, initialize, close };
