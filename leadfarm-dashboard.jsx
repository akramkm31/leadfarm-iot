import { useState, useEffect, useCallback } from "react";

const MOCK_DATA = [
  { id: 1, timestamp: "2026-02-28 10:00:00", flow1: 2.34, flow2: 1.89, vol1: 12.450, vol2: 9.870, lat: 35.6971, lon: -0.6308, speed: 4.2, hdop: 1.2, sats: 8, area_m2: 24500 },
  { id: 2, timestamp: "2026-02-28 10:00:10", flow1: 2.41, flow2: 1.92, vol1: 12.850, vol2: 10.190, lat: 35.6973, lon: -0.6305, speed: 3.8, hdop: 1.1, sats: 9, area_m2: 24500 },
  { id: 3, timestamp: "2026-02-28 10:00:20", flow1: 2.38, flow2: 1.85, vol1: 13.247, vol2: 10.498, lat: 35.6975, lon: -0.6302, speed: 4.5, hdop: 1.3, sats: 7, area_m2: 24500 },
  { id: 4, timestamp: "2026-02-28 10:00:30", flow1: 2.50, flow2: 1.95, vol1: 13.664, vol2: 10.823, lat: 35.6978, lon: -0.6299, speed: 4.1, hdop: 1.0, sats: 10, area_m2: 24500 },
  { id: 5, timestamp: "2026-02-28 10:00:40", flow1: 0.00, flow2: 0.00, vol1: 13.664, vol2: 10.823, lat: 35.6978, lon: -0.6299, speed: 0.0, hdop: 1.0, sats: 10, area_m2: 24500 },
];

const HISTORY = [
  { t: "09:50", f1: 2.1, f2: 1.7 }, { t: "09:51", f1: 2.3, f2: 1.8 }, { t: "09:52", f1: 2.5, f2: 1.9 },
  { t: "09:53", f1: 2.4, f2: 2.0 }, { t: "09:54", f1: 2.2, f2: 1.8 }, { t: "09:55", f1: 2.6, f2: 2.1 },
  { t: "09:56", f1: 2.3, f2: 1.9 }, { t: "09:57", f1: 2.5, f2: 2.0 }, { t: "09:58", f1: 2.4, f2: 1.8 },
  { t: "09:59", f1: 2.7, f2: 2.2 }, { t: "10:00", f1: 2.5, f2: 1.9 },
];

// ─── Mini sparkline SVG ───
function Sparkline({ data, dataKey, color, width = 200, height = 50 }) {
  if (!data.length) return null;
  const vals = data.map(d => d[dataKey]);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = max - min || 1;
  const points = vals.map((v, i) =>
    `${(i / (vals.length - 1)) * width},${height - ((v - min) / range) * (height - 4) - 2}`
  ).join(" ");
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      <polyline fill="none" stroke={color} strokeWidth="2" points={points} />
      <circle cx={width} cy={height - ((vals[vals.length-1] - min) / range) * (height - 4) - 2} r="3" fill={color} />
    </svg>
  );
}

// ─── Gauge component ───
function Gauge({ value, max, label, unit, color }) {
  const pct = Math.min(value / max, 1);
  const angle = -90 + pct * 180;
  const r = 50;
  const cx = 60, cy = 60;
  const rad = (a) => (a * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(-90));
  const y1 = cy + r * Math.sin(rad(-90));
  const x2 = cx + r * Math.cos(rad(angle));
  const y2 = cy + r * Math.sin(rad(angle));
  const large = pct > 0.5 ? 1 : 0;
  return (
    <div style={{ textAlign: "center" }}>
      <svg width="120" height="75" viewBox="0 0 120 75">
        <path d={`M ${x1} ${y1} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="#2a2a3a" strokeWidth="10" strokeLinecap="round" />
        {pct > 0 && (
          <path d={`M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" />
        )}
        <text x={cx} y={cy - 8} textAnchor="middle" fill="white" fontSize="16" fontWeight="700">{value.toFixed(1)}</text>
        <text x={cx} y={cy + 8} textAnchor="middle" fill="#8a8a9a" fontSize="10">{unit}</text>
      </svg>
      <div style={{ color: "#8a8a9a", fontSize: 11, marginTop: -4 }}>{label}</div>
    </div>
  );
}

// ─── Status badge ───
function Badge({ ok, labelOk, labelNo }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      background: ok ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)",
      color: ok ? "#22c55e" : "#ef4444",
      padding: "4px 12px", borderRadius: 20, fontSize: 13, fontWeight: 600
    }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: ok ? "#22c55e" : "#ef4444", display: "inline-block" }} />
      {ok ? labelOk : labelNo}
    </span>
  );
}

// ─── Card wrapper ───
function Card({ children, style }) {
  return (
    <div style={{
      background: "#12131a",
      border: "1px solid #1e1f2e",
      borderRadius: 16,
      padding: 20,
      ...style
    }}>
      {children}
    </div>
  );
}

// ─── API config panel ───
function ApiConfig({ config, setConfig, onClose }) {
  const [local, setLocal] = useState(config);
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)",
      display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100
    }}>
      <div style={{ background: "#12131a", border: "1px solid #1e1f2e", borderRadius: 16, padding: 28, width: 420 }}>
        <h3 style={{ color: "white", margin: "0 0 16px", fontSize: 18 }}>⚙️ Configuration API</h3>
        <label style={{ color: "#8a8a9a", fontSize: 13 }}>API Base URL</label>
        <input
          value={local.apiUrl}
          onChange={e => setLocal({ ...local, apiUrl: e.target.value })}
          style={{ width: "100%", padding: 10, background: "#1a1b2e", border: "1px solid #2a2b3e", borderRadius: 8, color: "white", fontSize: 14, marginTop: 4, marginBottom: 14, boxSizing: "border-box" }}
          placeholder="http://your-server.com/api"
        />
        <label style={{ color: "#8a8a9a", fontSize: 13 }}>Refresh Interval (seconds)</label>
        <input
          type="number"
          value={local.interval}
          onChange={e => setLocal({ ...local, interval: parseInt(e.target.value) || 5 })}
          style={{ width: "100%", padding: 10, background: "#1a1b2e", border: "1px solid #2a2b3e", borderRadius: 8, color: "white", fontSize: 14, marginTop: 4, marginBottom: 14, boxSizing: "border-box" }}
        />
        <label style={{ color: "#8a8a9a", fontSize: 13 }}>Device ID</label>
        <input
          value={local.deviceId}
          onChange={e => setLocal({ ...local, deviceId: e.target.value })}
          style={{ width: "100%", padding: 10, background: "#1a1b2e", border: "1px solid #2a2b3e", borderRadius: 8, color: "white", fontSize: 14, marginTop: 4, marginBottom: 14, boxSizing: "border-box" }}
          placeholder="ESP32-001"
        />
        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
          <button onClick={() => { setConfig(local); onClose(); }} style={{ flex: 1, padding: 10, background: "#22c55e", color: "#000", border: "none", borderRadius: 8, fontWeight: 700, cursor: "pointer", fontSize: 14 }}>Save</button>
          <button onClick={onClose} style={{ flex: 1, padding: 10, background: "#2a2b3e", color: "#aaa", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14 }}>Cancel</button>
        </div>
        <p style={{ color: "#555", fontSize: 11, marginTop: 12, lineHeight: 1.5 }}>
          L'API doit exposer GET /api/readings?device_id=XXX&limit=N<br/>
          Retourne JSON: [{"{timestamp, flow1, flow2, vol1, vol2, lat, lon, speed, hdop, sats, area_m2}"}]
        </p>
      </div>
    </div>
  );
}

// ─── Main Dashboard ───
export default function LeadFarmDashboard() {
  const [data, setData] = useState(MOCK_DATA);
  const [history, setHistory] = useState(HISTORY);
  const [liveMode, setLiveMode] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [apiStatus, setApiStatus] = useState("demo");
  const [config, setConfig] = useState({ apiUrl: "", interval: 5, deviceId: "ESP32-001" });
  const [lastUpdate, setLastUpdate] = useState(new Date().toLocaleTimeString());

  const latest = data[data.length - 1] || {};
  const prev = data.length > 1 ? data[data.length - 2] : latest;
  const gpsFix = latest.lat && latest.lat !== 0;
  const isFlowing = latest.flow1 > 0 || latest.flow2 > 0;

  // Fetch from real API
  const fetchData = useCallback(async () => {
    if (!config.apiUrl) return;
    try {
      const res = await fetch(`${config.apiUrl}/readings?device_id=${config.deviceId}&limit=20`);
      if (!res.ok) throw new Error("API error");
      const json = await res.json();
      if (json.length) {
        setData(json.slice(-5));
        setHistory(json.slice(-11).map(r => ({ t: r.timestamp.slice(11, 16), f1: r.flow1, f2: r.flow2 })));
        setApiStatus("connected");
      }
      setLastUpdate(new Date().toLocaleTimeString());
    } catch {
      setApiStatus("error");
    }
  }, [config.apiUrl, config.deviceId]);

  useEffect(() => {
    if (!liveMode || !config.apiUrl) return;
    fetchData();
    const iv = setInterval(fetchData, config.interval * 1000);
    return () => clearInterval(iv);
  }, [liveMode, config, fetchData]);

  // Demo mode: cycle mock data
  useEffect(() => {
    if (liveMode) return;
    setApiStatus("demo");
    const iv = setInterval(() => {
      setData(prev => {
        const last = prev[prev.length - 1];
        const jitter = () => (Math.random() - 0.5) * 0.4;
        const newEntry = {
          ...last,
          id: last.id + 1,
          timestamp: new Date().toISOString().slice(0, 19).replace("T", " "),
          flow1: Math.max(0, +(last.flow1 + jitter()).toFixed(2)),
          flow2: Math.max(0, +(last.flow2 + jitter()).toFixed(2)),
          vol1: +(last.vol1 + last.flow1 / 60 * 10).toFixed(3),
          vol2: +(last.vol2 + last.flow2 / 60 * 10).toFixed(3),
          lat: last.lat + (Math.random() - 0.5) * 0.0001,
          lon: last.lon + (Math.random() - 0.5) * 0.0001,
          speed: +(Math.random() * 6).toFixed(1),
          sats: 7 + Math.floor(Math.random() * 4),
        };
        return [...prev.slice(-4), newEntry];
      });
      setHistory(prev => {
        const newH = { t: new Date().toLocaleTimeString().slice(0, 5), f1: +(2 + Math.random()).toFixed(1), f2: +(1.5 + Math.random()).toFixed(1) };
        return [...prev.slice(-10), newH];
      });
      setLastUpdate(new Date().toLocaleTimeString());
    }, 3000);
    return () => clearInterval(iv);
  }, [liveMode]);

  const delta = (curr, previous) => {
    const d = curr - previous;
    if (Math.abs(d) < 0.01) return null;
    return d > 0 ? `▲ ${d.toFixed(2)}` : `▼ ${Math.abs(d).toFixed(2)}`;
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #0a0b12 0%, #0f1019 50%, #0a0b12 100%)",
      color: "white",
      fontFamily: "'Inter', -apple-system, sans-serif",
      padding: "20px 24px",
    }}>
      {showConfig && <ApiConfig config={config} setConfig={setConfig} onClose={() => setShowConfig(false)} />}

      {/* ─── Header ─── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12,
            background: "linear-gradient(135deg, #22c55e, #16a34a)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 22, fontWeight: 800, color: "#000"
          }}>🌱</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: -0.5 }}>
              Lead<span style={{ color: "#22c55e" }}>Farm</span>
            </h1>
            <span style={{ color: "#555", fontSize: 12 }}>Plateforme IoT — Traitement Phytosanitaire</span>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Badge ok={gpsFix} labelOk="GPS Fix" labelNo="No Fix" />
          <Badge ok={isFlowing} labelOk="En cours" labelNo="Arrêté" />
          <span style={{
            padding: "4px 10px", borderRadius: 12, fontSize: 12,
            background: apiStatus === "connected" ? "rgba(34,197,94,0.12)" : apiStatus === "error" ? "rgba(239,68,68,0.12)" : "rgba(100,100,255,0.12)",
            color: apiStatus === "connected" ? "#22c55e" : apiStatus === "error" ? "#ef4444" : "#818cf8"
          }}>
            {apiStatus === "demo" ? "Mode Démo" : apiStatus === "connected" ? "API Connectée" : "API Erreur"}
          </span>
          <button
            onClick={() => setLiveMode(!liveMode)}
            style={{
              padding: "6px 14px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600,
              background: liveMode ? "#22c55e" : "#2a2b3e", color: liveMode ? "#000" : "#aaa"
            }}
          >
            {liveMode ? "● LIVE" : "▶ Go Live"}
          </button>
          <button
            onClick={() => setShowConfig(true)}
            style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #2a2b3e", background: "transparent", color: "#888", cursor: "pointer", fontSize: 16 }}
          >⚙</button>
        </div>
      </div>

      {/* ─── Top stats row ─── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 14 }}>
        {[
          { label: "Débit Buse 1", value: latest.flow1, unit: "L/min", color: "#3b82f6", d: delta(latest.flow1, prev.flow1) },
          { label: "Débit Buse 2", value: latest.flow2, unit: "L/min", color: "#8b5cf6", d: delta(latest.flow2, prev.flow2) },
          { label: "Volume Total 1", value: latest.vol1, unit: "Litres", color: "#06b6d4", d: null },
          { label: "Volume Total 2", value: latest.vol2, unit: "Litres", color: "#f59e0b", d: null },
        ].map((s, i) => (
          <Card key={i}>
            <div style={{ color: "#6a6a7a", fontSize: 12, marginBottom: 6 }}>{s.label}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 28, fontWeight: 800, color: s.color }}>{(s.value || 0).toFixed(2)}</span>
              <span style={{ color: "#6a6a7a", fontSize: 13 }}>{s.unit}</span>
            </div>
            {s.d && <span style={{ fontSize: 11, color: s.d.startsWith("▲") ? "#22c55e" : "#ef4444" }}>{s.d}</span>}
          </Card>
        ))}
      </div>

      {/* ─── Middle row: Gauges + Chart + GPS ─── */}
      <div style={{ display: "grid", gridTemplateColumns: "220px 1fr 260px", gap: 14, marginBottom: 14 }}>
        {/* Gauges */}
        <Card>
          <div style={{ color: "#6a6a7a", fontSize: 12, marginBottom: 10 }}>Débitmètres</div>
          <Gauge value={latest.flow1 || 0} max={5} label="Buse 1" unit="L/min" color="#3b82f6" />
          <div style={{ height: 10 }} />
          <Gauge value={latest.flow2 || 0} max={5} label="Buse 2" unit="L/min" color="#8b5cf6" />
        </Card>

        {/* Chart */}
        <Card>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <span style={{ color: "#6a6a7a", fontSize: 12 }}>Historique Débits</span>
            <span style={{ color: "#444", fontSize: 11 }}>Dernière MAJ: {lastUpdate}</span>
          </div>
          <div style={{ display: "flex", gap: 20, alignItems: "end" }}>
            <div>
              <span style={{ color: "#3b82f6", fontSize: 11 }}>● Buse 1</span>
              <Sparkline data={history} dataKey="f1" color="#3b82f6" width={260} height={70} />
            </div>
            <div>
              <span style={{ color: "#8b5cf6", fontSize: 11 }}>● Buse 2</span>
              <Sparkline data={history} dataKey="f2" color="#8b5cf6" width={260} height={70} />
            </div>
          </div>
          {/* Mini bar chart */}
          <div style={{ display: "flex", gap: 3, marginTop: 14, alignItems: "end", height: 40 }}>
            {history.map((h, i) => (
              <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                <div style={{ width: "100%", height: (h.f1 / 4) * 35, background: "#3b82f6", borderRadius: "3px 3px 0 0", opacity: 0.7 }} />
                <div style={{ width: "100%", height: (h.f2 / 4) * 35, background: "#8b5cf6", borderRadius: "0 0 3px 3px", opacity: 0.7 }} />
                <span style={{ color: "#444", fontSize: 8 }}>{h.t}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* GPS Info */}
        <Card>
          <div style={{ color: "#6a6a7a", fontSize: 12, marginBottom: 12 }}>📡 GPS & Position</div>
          {[
            { k: "Latitude", v: (latest.lat || 0).toFixed(6) },
            { k: "Longitude", v: (latest.lon || 0).toFixed(6) },
            { k: "Vitesse", v: `${(latest.speed || 0).toFixed(1)} km/h` },
            { k: "HDOP", v: (latest.hdop || 0).toFixed(1) },
            { k: "Satellites", v: latest.sats || 0 },
            { k: "Surface", v: `${((latest.area_m2 || 0) / 10000).toFixed(2)} ha` },
          ].map((r, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #1a1b2e" }}>
              <span style={{ color: "#6a6a7a", fontSize: 13 }}>{r.k}</span>
              <span style={{ color: "white", fontSize: 13, fontWeight: 600 }}>{r.v}</span>
            </div>
          ))}
          {/* Mini map placeholder */}
          <div style={{
            marginTop: 12, height: 80, borderRadius: 10,
            background: "linear-gradient(135deg, #1a2e1a, #0f1f0f)",
            display: "flex", alignItems: "center", justifyContent: "center",
            border: "1px solid #1e2e1e", position: "relative", overflow: "hidden"
          }}>
            <div style={{ position: "absolute", width: 6, height: 6, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 12px #22c55e", top: "50%", left: "50%", transform: "translate(-50%, -50%)" }} />
            <span style={{ color: "#2a4a2a", fontSize: 11, position: "absolute", bottom: 4, right: 8 }}>
              {(latest.lat || 0).toFixed(4)}, {(latest.lon || 0).toFixed(4)}
            </span>
          </div>
        </Card>
      </div>

      {/* ─── Bottom: Recent readings table ─── */}
      <Card>
        <div style={{ color: "#6a6a7a", fontSize: 12, marginBottom: 10 }}>📋 Dernières Lectures</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #1e1f2e" }}>
                {["Timestamp", "Débit 1", "Débit 2", "Vol 1", "Vol 2", "Lat", "Lon", "Vitesse"].map(h => (
                  <th key={h} style={{ padding: "8px 10px", textAlign: "left", color: "#6a6a7a", fontWeight: 500, fontSize: 11 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((r, i) => (
                <tr key={r.id} style={{ borderBottom: "1px solid #0e0f18", background: i === 0 ? "rgba(34,197,94,0.04)" : "transparent" }}>
                  <td style={{ padding: "8px 10px", color: "#8a8a9a" }}>{r.timestamp}</td>
                  <td style={{ padding: "8px 10px", color: "#3b82f6", fontWeight: 600 }}>{r.flow1.toFixed(2)}</td>
                  <td style={{ padding: "8px 10px", color: "#8b5cf6", fontWeight: 600 }}>{r.flow2.toFixed(2)}</td>
                  <td style={{ padding: "8px 10px" }}>{r.vol1.toFixed(3)} L</td>
                  <td style={{ padding: "8px 10px" }}>{r.vol2.toFixed(3)} L</td>
                  <td style={{ padding: "8px 10px", color: "#6a6a7a", fontSize: 12 }}>{r.lat.toFixed(5)}</td>
                  <td style={{ padding: "8px 10px", color: "#6a6a7a", fontSize: 12 }}>{r.lon.toFixed(5)}</td>
                  <td style={{ padding: "8px 10px" }}>{r.speed.toFixed(1)} km/h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ─── Footer ─── */}
      <div style={{ textAlign: "center", marginTop: 20, color: "#333", fontSize: 11 }}>
        LeadFarm IoT Platform © 2026 — Device: {config.deviceId} — Contrôle Phytosanitaire & Traçabilité
      </div>
    </div>
  );
}
