"""
LeadFarm IoT Backend — FastAPI + SQLite
========================================
pip install fastapi uvicorn
Run: uvicorn leadfarm_api:app --host 0.0.0.0 --port 8000
Open: http://localhost:8000
"""

from fastapi import FastAPI, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import Optional
import sqlite3
import datetime
import csv
import io
import os

app = FastAPI(title="LeadFarm IoT API", version="2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "leadfarm.db"

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    conn.execute("""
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
    """)
    conn.execute("""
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
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_device_time ON readings(device_id, timestamp DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_session_device ON sessions(device_id, start_time DESC)")
    conn.commit()
    conn.close()

init_db()


class SensorReading(BaseModel):
    device_id: str = "ESP32-001"
    flow1: float = 0
    flow2: float = 0
    vol1: float = 0
    vol2: float = 0
    lat: Optional[float] = None
    lon: Optional[float] = None
    speed: Optional[float] = None
    hdop: Optional[float] = None
    sats: Optional[int] = None
    area_m2: Optional[float] = 0
    timestamp: Optional[str] = None


class SessionCreate(BaseModel):
    device_id: str = "ESP32-001"
    name: Optional[str] = None
    area_ha: float = 0
    notes: Optional[str] = None


# ─── Readings ───

@app.post("/api/readings")
def post_reading(reading: SensorReading):
    ts = reading.timestamp or datetime.datetime.utcnow().isoformat(sep=" ", timespec="seconds")
    conn = get_db()
    conn.execute(
        """INSERT INTO readings (device_id, timestamp, flow1, flow2, vol1, vol2, lat, lon, speed, hdop, sats, area_m2)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (reading.device_id, ts, reading.flow1, reading.flow2,
         reading.vol1, reading.vol2, reading.lat, reading.lon,
         reading.speed, reading.hdop, reading.sats, reading.area_m2)
    )
    conn.commit()
    conn.close()
    return {"status": "ok", "timestamp": ts}


@app.get("/api/readings")
def get_readings(device_id: str = "ESP32-001", limit: int = Query(50, le=1000)):
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT ?",
        (device_id, limit)
    ).fetchall()
    conn.close()
    return [dict(r) for r in reversed(rows)]


@app.get("/api/readings/latest")
def get_latest(device_id: str = "ESP32-001"):
    conn = get_db()
    row = conn.execute(
        "SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1",
        (device_id,)
    ).fetchone()
    conn.close()
    return dict(row) if row else {}


@app.get("/api/readings/export")
def export_csv(device_id: str = "ESP32-001", limit: int = Query(500, le=10000)):
    conn = get_db()
    rows = conn.execute(
        "SELECT timestamp, flow1, flow2, vol1, vol2, lat, lon, speed, hdop, sats, area_m2 FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT ?",
        (device_id, limit)
    ).fetchall()
    conn.close()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["timestamp", "flow1", "flow2", "vol1", "vol2", "lat", "lon", "speed", "hdop", "sats", "area_m2"])
    for r in reversed(rows):
        writer.writerow(dict(r).values())

    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=leadfarm_{device_id}_{datetime.date.today()}.csv"}
    )


# ─── Stats ───

@app.get("/api/stats")
def get_stats(device_id: str = "ESP32-001"):
    conn = get_db()
    row = conn.execute("""
        SELECT
            COUNT(*) as total_readings,
            COALESCE(MAX(vol1), 0) as total_vol1,
            COALESCE(MAX(vol2), 0) as total_vol2,
            COALESCE(MAX(area_m2), 0) as area_m2,
            MIN(timestamp) as first_reading,
            MAX(timestamp) as last_reading,
            COALESCE(AVG(flow1), 0) as avg_flow1,
            COALESCE(AVG(flow2), 0) as avg_flow2,
            COALESCE(MAX(flow1), 0) as max_flow1,
            COALESCE(MAX(flow2), 0) as max_flow2,
            COALESCE(AVG(speed), 0) as avg_speed,
            COALESCE(AVG(sats), 0) as avg_sats
        FROM readings WHERE device_id = ?
    """, (device_id,)).fetchone()
    conn.close()
    return dict(row)


@app.get("/api/dashboard")
def dashboard_data(device_id: str = "ESP32-001"):
    conn = get_db()
    latest = conn.execute(
        "SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1",
        (device_id,)
    ).fetchone()

    history = conn.execute(
        "SELECT timestamp, flow1, flow2, vol1, vol2, lat, lon, speed, sats FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 60",
        (device_id,)
    ).fetchall()

    stats = conn.execute("""
        SELECT COUNT(*) as total_readings,
            COALESCE(MAX(vol1), 0) as total_vol1,
            COALESCE(MAX(vol2), 0) as total_vol2,
            COALESCE(MAX(area_m2), 0) as area_m2,
            COALESCE(AVG(flow1), 0) as avg_flow1,
            COALESCE(AVG(flow2), 0) as avg_flow2
        FROM readings WHERE device_id = ?
    """, (device_id,)).fetchone()

    active_session = conn.execute(
        "SELECT * FROM sessions WHERE device_id = ? AND status = 'active' ORDER BY start_time DESC LIMIT 1",
        (device_id,)
    ).fetchone()

    conn.close()

    return {
        "latest": dict(latest) if latest else None,
        "history": [dict(r) for r in reversed(history)],
        "stats": dict(stats),
        "active_session": dict(active_session) if active_session else None,
    }


# ─── Sessions ───

@app.post("/api/sessions")
def create_session(session: SessionCreate):
    ts = datetime.datetime.utcnow().isoformat(sep=" ", timespec="seconds")
    conn = get_db()

    last = conn.execute(
        "SELECT vol1, vol2 FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1",
        (session.device_id,)
    ).fetchone()

    start_vol1 = last["vol1"] if last else 0
    start_vol2 = last["vol2"] if last else 0

    cur = conn.execute(
        """INSERT INTO sessions (device_id, name, start_time, start_vol1, start_vol2, area_ha, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (session.device_id, session.name or f"Session {ts[:10]}", ts, start_vol1, start_vol2, session.area_ha, session.notes)
    )
    conn.commit()
    session_id = cur.lastrowid
    conn.close()
    return {"status": "ok", "session_id": session_id, "start_time": ts}


@app.put("/api/sessions/{session_id}/stop")
def stop_session(session_id: int):
    ts = datetime.datetime.utcnow().isoformat(sep=" ", timespec="seconds")
    conn = get_db()

    session = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    if not session:
        conn.close()
        return {"error": "Session not found"}

    last = conn.execute(
        "SELECT vol1, vol2 FROM readings WHERE device_id = ? ORDER BY timestamp DESC LIMIT 1",
        (session["device_id"],)
    ).fetchone()

    end_vol1 = last["vol1"] if last else 0
    end_vol2 = last["vol2"] if last else 0

    conn.execute(
        "UPDATE sessions SET end_time = ?, end_vol1 = ?, end_vol2 = ?, status = 'completed' WHERE id = ?",
        (ts, end_vol1, end_vol2, session_id)
    )
    conn.commit()
    conn.close()

    vol_used = (end_vol1 - session["start_vol1"]) + (end_vol2 - session["start_vol2"])
    return {"status": "ok", "session_id": session_id, "end_time": ts, "volume_used": round(vol_used, 2)}


@app.get("/api/sessions")
def get_sessions(device_id: str = "ESP32-001", limit: int = Query(20, le=100)):
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM sessions WHERE device_id = ? ORDER BY start_time DESC LIMIT ?",
        (device_id, limit)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


# ─── Devices ───

@app.get("/api/devices")
def list_devices():
    conn = get_db()
    rows = conn.execute(
        "SELECT DISTINCT device_id, MAX(timestamp) as last_seen, COUNT(*) as readings FROM readings GROUP BY device_id"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.get("/api/health")
def health():
    conn = get_db()
    count = conn.execute("SELECT COUNT(*) as c FROM readings").fetchone()["c"]
    conn.close()
    return {"status": "ok", "readings_count": count, "timestamp": datetime.datetime.utcnow().isoformat()}


# ─── Serve Dashboard ───

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")

@app.get("/")
def serve_dashboard():
    index_path = os.path.join(STATIC_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return {"service": "LeadFarm IoT API", "version": "2.0", "dashboard": "/static/index.html", "docs": "/docs"}

if os.path.isdir(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
