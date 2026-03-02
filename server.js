import express from 'express';
import cors from 'cors';
import initSqlJs from 'sql.js';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 8000;
const DB_FILE = join(__dirname, 'leadfarm.db');

app.use(cors());
app.use(express.json());
app.use(express.static(join(__dirname, 'static')));

// ─── SQLite via sql.js (pure JS, zero compilation) ───
let db;

async function initDB() {
  const SQL = await initSqlJs();

  if (existsSync(DB_FILE)) {
    const buf = readFileSync(DB_FILE);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      flow1 REAL DEFAULT 0,
      flow2 REAL DEFAULT 0,
      vol1 REAL DEFAULT 0,
      vol2 REAL DEFAULT 0,
      lat REAL,
      lon REAL,
      speed REAL,
      hdop REAL,
      sats INTEGER,
      area_m2 REAL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      name TEXT,
      start_time TEXT NOT NULL,
      end_time TEXT,
      start_vol1 REAL DEFAULT 0,
      start_vol2 REAL DEFAULT 0,
      end_vol1 REAL,
      end_vol2 REAL,
      area_ha REAL DEFAULT 0,
      status TEXT DEFAULT 'active',
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`CREATE INDEX IF NOT EXISTS idx_device_time ON readings(device_id, timestamp DESC)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_session_device ON sessions(device_id, start_time DESC)`);
}

function saveDB() {
  const data = db.export();
  writeFileSync(DB_FILE, Buffer.from(data));
}

// Auto-save every 30s
setInterval(saveDB, 30000);

// Helper: run SELECT and return array of objects
function query(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  const rows = query(sql, params);
  return rows[0] || null;
}

// ─── Routes: Readings ───

app.post('/api/readings', (req, res) => {
  const r = req.body;
  const ts = r.timestamp || new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.run(
    `INSERT INTO readings (device_id, timestamp, flow1, flow2, vol1, vol2, lat, lon, speed, hdop, sats, area_m2)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [r.device_id || 'ESP32-001', ts, r.flow1 || 0, r.flow2 || 0,
     r.vol1 || 0, r.vol2 || 0, r.lat ?? null, r.lon ?? null,
     r.speed ?? null, r.hdop ?? null, r.sats ?? null, r.area_m2 || 0]
  );
  saveDB();
  res.json({ status: 'ok', timestamp: ts });
});

app.get('/api/readings', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  const limit = Math.min(parseInt(req.query.limit) || 50, 1000);
  const rows = query('SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT ?', [deviceId, limit]);
  res.json(rows.reverse());
});

app.get('/api/readings/latest', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  res.json(queryOne('SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1', [deviceId]) || {});
});

app.get('/api/readings/export', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  const limit = Math.min(parseInt(req.query.limit) || 500, 10000);
  const rows = query('SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT ?', [deviceId, limit]).reverse();

  const header = 'timestamp,flow1,flow2,vol1,vol2,lat,lon,speed,hdop,sats,area_m2\n';
  const csv = header + rows.map(r =>
    `${r.timestamp},${r.flow1},${r.flow2},${r.vol1},${r.vol2},${r.lat},${r.lon},${r.speed},${r.hdop},${r.sats},${r.area_m2}`
  ).join('\n');

  const today = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=leadfarm_${deviceId}_${today}.csv`);
  res.send(csv);
});

// ─── Routes: Stats ───

app.get('/api/stats', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  res.json(queryOne(`
    SELECT COUNT(*) as total_readings,
      COALESCE(MAX(vol1), 0) as total_vol1, COALESCE(MAX(vol2), 0) as total_vol2,
      COALESCE(MAX(area_m2), 0) as area_m2,
      MIN(timestamp) as first_reading, MAX(timestamp) as last_reading,
      COALESCE(AVG(flow1), 0) as avg_flow1, COALESCE(AVG(flow2), 0) as avg_flow2,
      COALESCE(MAX(flow1), 0) as max_flow1, COALESCE(MAX(flow2), 0) as max_flow2,
      COALESCE(AVG(speed), 0) as avg_speed, COALESCE(AVG(sats), 0) as avg_sats
    FROM readings WHERE device_id = ?
  `, [deviceId]) || {});
});

app.get('/api/dashboard', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  res.json({
    latest: queryOne('SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1', [deviceId]),
    history: query('SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 60', [deviceId]).reverse(),
    stats: queryOne(`SELECT COUNT(*) as total_readings, COALESCE(MAX(vol1),0) as total_vol1, COALESCE(MAX(vol2),0) as total_vol2,
      COALESCE(MAX(area_m2),0) as area_m2, COALESCE(AVG(flow1),0) as avg_flow1, COALESCE(AVG(flow2),0) as avg_flow2
      FROM readings WHERE device_id = ?`, [deviceId]),
    active_session: queryOne("SELECT * FROM sessions WHERE device_id = ? AND status = 'active' ORDER BY start_time DESC LIMIT 1", [deviceId]),
  });
});

// ─── Routes: Sessions ───

app.post('/api/sessions', (req, res) => {
  const s = req.body;
  const deviceId = s.device_id || 'ESP32-001';
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const last = queryOne('SELECT vol1, vol2 FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1', [deviceId]);

  db.run(
    `INSERT INTO sessions (device_id, name, start_time, start_vol1, start_vol2, area_ha, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [deviceId, s.name || `Session ${ts.slice(0, 10)}`, ts, last?.vol1 || 0, last?.vol2 || 0, s.area_ha || 0, s.notes || null]
  );
  saveDB();

  const id = queryOne('SELECT last_insert_rowid() as id')?.id;
  res.json({ status: 'ok', session_id: id, start_time: ts });
});

app.put('/api/sessions/:id/stop', (req, res) => {
  const sessionId = parseInt(req.params.id);
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const session = queryOne('SELECT * FROM sessions WHERE id = ?', [sessionId]);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const last = queryOne('SELECT vol1, vol2 FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1', [session.device_id]);
  const endVol1 = last?.vol1 || 0;
  const endVol2 = last?.vol2 || 0;

  db.run("UPDATE sessions SET end_time = ?, end_vol1 = ?, end_vol2 = ?, status = 'completed' WHERE id = ?",
    [ts, endVol1, endVol2, sessionId]);
  saveDB();

  const volUsed = (endVol1 - session.start_vol1) + (endVol2 - session.start_vol2);
  res.json({ status: 'ok', session_id: sessionId, end_time: ts, volume_used: Math.round(volUsed * 100) / 100 });
});

app.get('/api/sessions', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  const limit = Math.min(parseInt(req.query.limit) || 20, 100);
  res.json(query('SELECT * FROM sessions WHERE device_id = ? ORDER BY start_time DESC LIMIT ?', [deviceId, limit]));
});

// ─── Routes: Devices & Health ───

app.get('/api/devices', (_req, res) => {
  res.json(query("SELECT DISTINCT device_id, MAX(timestamp) as last_seen, COUNT(*) as readings FROM readings GROUP BY device_id"));
});

app.get('/api/health', (_req, res) => {
  const count = queryOne('SELECT COUNT(*) as c FROM readings')?.c || 0;
  res.json({ status: 'ok', readings_count: count, timestamp: new Date().toISOString() });
});

// ─── Start ───
initDB().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  LeadFarm IoT Server`);
    console.log(`  http://localhost:${PORT}`);
    console.log(`  API: POST/GET /api/readings, GET /api/dashboard\n`);
  });
});
