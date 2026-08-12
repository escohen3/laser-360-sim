import { useEffect, useRef, useState } from "react";
import { createSatelliteScene } from "./scene/createSatelliteScene.js";
import "./App.css";

const INITIAL_TELEMETRY = {
  uptime: 0,
  fps: 0,
  style: "schematic",
  satellites: 7,
  surfaceLinks: 0,
  laserChannels: 0,
  activeChannels: 0,
  activeRelayHops: 0,
  successfulConnections: 0,
  failedConnections: 0,
  successRate: 100,
  earthRotation: 0,
  axialTilt: 23.44,
  rotationAxis: [0, 1, 0],
  orbitPhase: 0,
  orbitRadius: 5.22,
  orbitSpeed: 0.105,
  maxRelayHops: 5,
  cameraDistance: 18.5,
  focus: "EARTH",
};

function Metric({ label, value, unit, accent = false }) {
  return (
    <div className="telemetry-metric">
      <dt>{label}</dt>
      <dd className={accent ? "metric-accent" : undefined}>
        {value}<span>{unit}</span>
      </dd>
    </div>
  );
}

function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return [hours, minutes, secs].map((value) => String(value).padStart(2, "0")).join(":");
}

export default function App() {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const [style, setStyle] = useState("schematic");
  const [panelOpen, setPanelOpen] = useState(true);
  const [telemetry, setTelemetry] = useState(INITIAL_TELEMETRY);
  const [messageLog, setMessageLog] = useState([]);

  useEffect(() => {
    if (!mountRef.current) return undefined;
    const scene = createSatelliteScene(
      mountRef.current,
      setTelemetry,
      (message) => {
        setMessageLog((current) => [message, ...current].slice(0, 10));
      }
    );
    sceneRef.current = scene;
    return () => scene.dispose();
  }, []);

  useEffect(() => {
    if (telemetry.focus === "EARTH") return;
    const focusedSatellite = Number(telemetry.focus.replace("SAT-", ""));
    setMessageLog((current) =>
      current.filter((message) => message.satellite === focusedSatellite)
    );
  }, [telemetry.focus]);

  function toggleStyle() {
    const nextStyle = style === "schematic" ? "rendered" : "schematic";
    setStyle(nextStyle);
    sceneRef.current?.setStyle(nextStyle);
  }

  return (
    <main className="satellite-scene-shell">
      <div
        ref={mountRef}
        className="satellite-scene"
        aria-label="Interactive satellite network surrounding Earth"
      />
      <aside
        id="telemetry-panel"
        className={`telemetry-panel${panelOpen ? "" : " telemetry-panel-hidden"}`}
        aria-label="Live constellation telemetry"
        aria-hidden={!panelOpen}
      >
        <header className="telemetry-header">
          <div>
            <p className="eyebrow">L360 / CONSTELLATION</p>
          </div>
          <span className="live-indicator"><i />LIVE</span>
        </header>

        <section className="telemetry-section overview-section">
          <div className="section-label"><span>01</span> SYSTEM STATUS</div>
          <div className="hero-status">
            <div className="signal-orbit"><i /><i /><b>{telemetry.satellites}</b></div>
            <div><strong>NOMINAL</strong><span>ALL SYSTEMS ONLINE</span></div>
          </div>
          <dl className="metric-grid">
            <Metric label="SATELLITES" value={String(telemetry.satellites).padStart(2, "0")} accent />
            <Metric label="ACTIVE CHANNELS" value={`${telemetry.activeChannels}/${telemetry.laserChannels}`} />
            <Metric label="SURFACE LINKS" value={String(telemetry.surfaceLinks).padStart(2, "0")} />
            <Metric label="RELAY HOPS" value={telemetry.activeRelayHops} />
          </dl>
        </section>

        <section className="telemetry-section">
          <div className="section-label"><span>02</span> CONNECTIONS</div>
          <div className="success-readout">
            <span>SUCCESS RATE</span>
            <strong>{telemetry.successRate.toFixed(1)}<small>%</small></strong>
            <div className="success-track"><i style={{ width: `${telemetry.successRate}%` }} /></div>
          </div>
          <dl className="metric-grid compact-grid">
            <Metric label="SUCCESSFUL" value={telemetry.successfulConnections} accent />
            <Metric label="MISSED" value={telemetry.failedConnections} />
            <Metric label="CHANNELS" value={telemetry.laserChannels} />
            <Metric label="MAX HOPS" value={telemetry.maxRelayHops} />
          </dl>
        </section>

        <section className="telemetry-section">
          <div className="section-label"><span>03</span> ORBITAL DATA</div>
          <dl className="data-list">
            <Metric label="EARTH ROTATION" value={telemetry.earthRotation.toFixed(2)} unit="°" />
            <Metric label="AXIAL TILT" value={telemetry.axialTilt.toFixed(2)} unit="°" />
            <Metric label="CONSTELLATION PHASE" value={telemetry.orbitPhase.toFixed(2)} unit="°" />
            <Metric label="ORBIT RADIUS" value={telemetry.orbitRadius.toFixed(2)} unit="R" />
            <Metric label="ANGULAR VELOCITY" value={telemetry.orbitSpeed.toFixed(3)} unit="rad/s" />
            <Metric label="ROTATION AXIS" value={telemetry.rotationAxis.map((value) => value.toFixed(2)).join("  ")} />
          </dl>
          <footer className="telemetry-footer">
            <div><span>FOCUS</span><strong>{telemetry.focus}</strong></div>
            <div><span>CAM RANGE</span><strong>{telemetry.cameraDistance.toFixed(2)} R</strong></div>
            <div><span>UPTIME</span><strong>{formatTime(telemetry.uptime)}</strong></div>
            <div><span>RENDER</span><strong>{telemetry.fps.toFixed(0)} FPS</strong></div>
          </footer>
        </section>

        <section className="telemetry-section message-section">
          <div className="section-label"><span>04</span> MESSAGE LOG</div>
          <ol className="message-log" aria-live="polite">
            {messageLog.length === 0 ? (
              <li className="message-empty">AWAITING SIGNAL</li>
            ) : (
              messageLog.map((message, index) => (
                <li key={`${message.receivedAt}-${index}`}>
                  <div className="message-meta">
                    <strong>{message.recipient}</strong>
                    <span>SAT-{String(message.satellite).padStart(2, "0")} · {formatTime(message.receivedAt)}</span>
                  </div>
                  <p>{message.body}</p>
                </li>
              ))
            )}
          </ol>
        </section>
      </aside>
      <div className={`scene-controls${panelOpen ? "" : " panel-closed"}`}>
        <button
          className="panel-toggle"
          type="button"
          onClick={() => setPanelOpen((open) => !open)}
          aria-controls="telemetry-panel"
          aria-expanded={panelOpen}
        >
          {panelOpen ? "Hide panel" : "Show panel"}
        </button>
        <button
          className="style-toggle"
          type="button"
          onClick={toggleStyle}
          aria-pressed={style === "rendered"}
        >
          {style === "schematic" ? "Rendered view" : "Schematic view"}
        </button>
      </div>
    </main>
  );
}
