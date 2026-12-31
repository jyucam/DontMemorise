import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { isEllipticalOrbit, orbitSource, runOrbitPython, toCartesianPoints } from '../lib/pyodide-orbit';
import type { OrbitData } from '../lib/pyodide-orbit';
import { formatSimulationTopic } from '../lib/simulations';

const ANIMATION_DURATION_MS = 8000;

export default function OrbitPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const elapsedRef = useRef(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [restartNonce, setRestartNonce] = useState(0);
  const [r0, setR0] = useState(7000);
  const [radialSpeed0, setRadialSpeed0] = useState(0);
  const [tangentialSpeed0, setTangentialSpeed0] = useState(300e3);
  const [N, setN] = useState(1000);
  const [usePeriod, setUsePeriod] = useState(true);
  const [duration, setDuration] = useState(1);
  const [data, setData] = useState<OrbitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const points = useMemo(() => data ? toCartesianPoints(data) : [], [data]);
  const usingPeriod = usePeriod && isEllipticalOrbit({ tangentialSpeed0, r0, radialSpeed0 });

  useEffect(() => {
    document.title = "Orbital Motion — Don't Memorise";
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const result = await runOrbitPython({
          tangentialSpeed0,
          r0,
          radialSpeed0,
          N,
          duration: usingPeriod ? null : duration,
        });
        if (!cancelled) {
          setData(result);
          elapsedRef.current = 0;
          setPlaying(true);
        }
      } catch (caught) {
        if (!cancelled) {
          setData(null);
          setError(caught instanceof Error ? caught.message : 'Unable to run the Python orbit.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [N, duration, r0, radialSpeed0, tangentialSpeed0, usingPeriod]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    if (points.length < 2) {
      context.resetTransform();
      context.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let animationFrame = 0;
    let previousTimestamp: number | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const draw = (elapsed: number) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = window.devicePixelRatio || 1;

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);

      const maxRadius = Math.max(...points.map(point => Math.hypot(point.x, point.y)));
      const scale = Math.min(width, height) * 0.42 / maxRadius;
      const centerX = width / 2;
      const centerY = height / 2;
      const toCanvas = (point: { x: number; y: number }) => ({
        x: centerX + point.x * scale,
        y: centerY - point.y * scale,
      });

      context.beginPath();
      points.forEach((point, i) => {
        const canvasPoint = toCanvas(point);
        if (i === 0) context.moveTo(canvasPoint.x, canvasPoint.y);
        else context.lineTo(canvasPoint.x, canvasPoint.y);
      });
      context.strokeStyle = '#94a3b8';
      context.lineWidth = 1.5;
      context.stroke();

      context.beginPath();
      context.arc(centerX, centerY, 11, 0, Math.PI * 2);
      context.fillStyle = '#f59e0b';
      context.fill();

      const progress = (elapsed % ANIMATION_DURATION_MS) / ANIMATION_DURATION_MS;
      const rawIndex = progress * (points.length - 1);
      const index = Math.floor(rawIndex);
      const nextIndex = Math.min(index + 1, points.length - 1);
      const interpolation = rawIndex - index;
      const current = points[index];
      const next = points[nextIndex];
      const position = {
        x: current.x + (next.x - current.x) * interpolation,
        y: current.y + (next.y - current.y) * interpolation,
      };
      const canvasPosition = toCanvas(position);

      context.beginPath();
      context.arc(canvasPosition.x, canvasPosition.y, 7, 0, Math.PI * 2);
      context.fillStyle = '#2563eb';
      context.fill();
    };

    const animate = (timestamp: number) => {
      if (previousTimestamp !== null) {
        elapsedRef.current += (timestamp - previousTimestamp) * speed;
      }
      previousTimestamp = timestamp;
      draw(elapsedRef.current);
      animationFrame = requestAnimationFrame(animate);
    };

    resizeObserver = new ResizeObserver(() => draw(elapsedRef.current));
    resizeObserver.observe(canvas);

    if (playing) {
      animationFrame = requestAnimationFrame(animate);
    } else {
      draw(elapsedRef.current);
    }

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
    };
  }, [points, playing, restartNonce, speed]);

  const restart = () => {
    elapsedRef.current = 0;
    setPlaying(true);
    setRestartNonce(value => value + 1);
  };

  return (
    <main className="app orbit-page">
      <Link className="back-link" to="/resources/simulations">← Simulations</Link>
      <div className="eyebrow">IB Diploma Physics · {formatSimulationTopic('D1')}</div>
      <h1>Orbital Motion</h1>
      <p className="lead">
        The Python simulation runs in your browser through Pyodide. Change the initial
        position and velocities, then animate the resulting trajectory.
      </p>
      <section className="orbit-panel" aria-label="Animated elliptical orbit">
        <canvas
          ref={canvasRef}
          className="orbit-canvas"
          role="img"
          aria-label="Animated elliptical orbit around a central body"
        >
          Animated elliptical orbit.
        </canvas>
        {loading && <p className="orbit-status" role="status">Loading Pyodide and running Python…</p>}
        {error && <p className="orbit-status orbit-error" role="alert">{error}</p>}
        {data && (
          <p className="orbit-status">
            {data.trajectory_type} · duration {data.duration.toFixed(3)} s
            {data.period !== null ? ` · period ${data.period.toFixed(3)} s` : ''}
          </p>
        )}
        <div className="orbit-controls">
          <button type="button" onClick={() => setPlaying(value => !value)}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" onClick={restart}>Restart</button>
          <label>
            Speed
            <select value={speed} onChange={event => setSpeed(Number(event.target.value))}>
              <option value="0.5">0.5×</option>
              <option value="1">1×</option>
              <option value="2">2×</option>
            </select>
          </label>
          <span>Python/Pyodide simulation</span>
        </div>
        <div className="orbit-inputs">
          <label>Initial radius (m)
            <input type="number" value={r0} onChange={event => setR0(Number(event.target.value))} />
          </label>
          <label>Initial radial speed (m/s)
            <input type="number" value={radialSpeed0} onChange={event => setRadialSpeed0(Number(event.target.value))} />
          </label>
          <label>Initial tangential speed (m/s)
            <input type="number" value={tangentialSpeed0} onChange={event => setTangentialSpeed0(Number(event.target.value))} />
          </label>
          <label>Steps
            <input type="number" min="3" value={N} onChange={event => setN(Number(event.target.value))} />
          </label>
          <label>Duration (s)
            <input type="number" min="0.001" step="0.001" value={duration}
              disabled={usingPeriod} onChange={event => setDuration(Number(event.target.value))} />
          </label>
          <label>
            <input type="checkbox" checked={usePeriod} onChange={event => setUsePeriod(event.target.checked)} />
            Use one orbital period when elliptical
          </label>
        </div>
      </section>
      <details className="orbit-code">
        <summary>View Python code (orbit.py)</summary>
        <pre><code>{orbitSource}</code></pre>
      </details>
    </main>
  );
}
