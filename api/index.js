import express from 'express';
import cors from 'cors';
import initSqlJs from 'sql.js';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors());
app.use(express.json());

let db;
let dbReady;

async function initDB() {
  const SQL = await initSqlJs();
  db = new SQL.Database();
  db.run(`
    CREATE TABLE IF NOT EXISTS readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL, timestamp TEXT NOT NULL,
      flow1 REAL DEFAULT 0, flow2 REAL DEFAULT 0,
      vol1 REAL DEFAULT 0, vol2 REAL DEFAULT 0,
      lat REAL, lon REAL, speed REAL, hdop REAL, sats INTEGER,
      area_m2 REAL DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL, name TEXT, start_time TEXT NOT NULL,
      end_time TEXT, start_vol1 REAL DEFAULT 0, start_vol2 REAL DEFAULT 0,
      end_vol1 REAL, end_vol2 REAL, area_ha REAL DEFAULT 0,
      status TEXT DEFAULT 'active', notes TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
  db.run(`CREATE INDEX IF NOT EXISTS idx_device_time ON readings(device_id, timestamp DESC)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_session_device ON sessions(device_id, start_time DESC)`);
}

dbReady = initDB();

function query(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  return query(sql, params)[0] || null;
}

app.post('/api/readings', (req, res) => {
  const r = req.body;
  const ts = r.timestamp || new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.run(
    `INSERT INTO readings (device_id, timestamp, flow1, flow2, vol1, vol2, lat, lon, speed, hdop, sats, area_m2)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [r.device_id || 'ESP32-001', ts, r.flow1||0, r.flow2||0, r.vol1||0, r.vol2||0,
     r.lat??null, r.lon??null, r.speed??null, r.hdop??null, r.sats??null, r.area_m2||0]
  );
  res.json({ status: 'ok', timestamp: ts });
});

app.get('/api/readings', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  const limit = Math.min(parseInt(req.query.limit) || 50, 1000);
  res.json(query('SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT ?', [deviceId, limit]).reverse());
});

app.get('/api/readings/latest', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  res.json(queryOne('SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1', [deviceId]) || {});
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

app.get('/api/stats', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  res.json(queryOne(`
    SELECT COUNT(*) as total_readings,
      COALESCE(MAX(vol1),0) as total_vol1, COALESCE(MAX(vol2),0) as total_vol2,
      COALESCE(MAX(area_m2),0) as area_m2, MIN(timestamp) as first_reading, MAX(timestamp) as last_reading,
      COALESCE(AVG(flow1),0) as avg_flow1, COALESCE(AVG(flow2),0) as avg_flow2,
      COALESCE(MAX(flow1),0) as max_flow1, COALESCE(MAX(flow2),0) as max_flow2,
      COALESCE(AVG(speed),0) as avg_speed, COALESCE(AVG(sats),0) as avg_sats
    FROM readings WHERE device_id = ?
  `, [deviceId]) || {});
});

app.post('/api/sessions', (req, res) => {
  const s = req.body;
  const deviceId = s.device_id || 'ESP32-001';
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const last = queryOne('SELECT vol1, vol2 FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1', [deviceId]);
  db.run(
    `INSERT INTO sessions (device_id, name, start_time, start_vol1, start_vol2, area_ha, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [deviceId, s.name || `Session ${ts.slice(0,10)}`, ts, last?.vol1||0, last?.vol2||0, s.area_ha||0, s.notes||null]
  );
  const id = queryOne('SELECT last_insert_rowid() as id')?.id;
  res.json({ status: 'ok', session_id: id, start_time: ts });
});

app.get('/api/sessions', (req, res) => {
  const deviceId = req.query.device_id || 'ESP32-001';
  const limit = Math.min(parseInt(req.query.limit) || 20, 100);
  res.json(query('SELECT * FROM sessions WHERE device_id = ? ORDER BY start_time DESC LIMIT ?', [deviceId, limit]));
});

app.get('/api/devices', (_req, res) => {
  res.json(query("SELECT DISTINCT device_id, MAX(timestamp) as last_seen, COUNT(*) as readings FROM readings GROUP BY device_id"));
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', readings_count: queryOne('SELECT COUNT(*) as c FROM readings')?.c || 0, timestamp: new Date().toISOString() });
});

export default async function handler(req, res) {
  await dbReady;
  return app(req, res);
}
