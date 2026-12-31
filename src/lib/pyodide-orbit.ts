import orbitSource from '../../python_sims/orbit.py?raw';

interface Pyodide {
  runPython: (source: string) => unknown;
}

interface PyodideLoader {
  (options: { indexURL: string }): Promise<Pyodide>;
}

declare global {
  interface Window {
    loadPyodide?: PyodideLoader;
  }
}

export interface OrbitOptions {
  tangentialSpeed0: number;
  r0: number;
  radialSpeed0: number;
  N: number;
  duration: number | null;
}

export interface OrbitData {
  radii: number[];
  angles: number[];
  period: number | null;
  dt: number;
  duration: number;
  trajectory_type: 'ellipse' | 'parabola' | 'hyperbola';
}

export interface OrbitPoint {
  x: number;
  y: number;
}

const PYODIDE_VERSION = '0.27.7';
const PYODIDE_INDEX_URL =
  `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
let pyodidePromise: Promise<Pyodide> | null = null;
let sourceLoaded = false;

function loadPyodideScript(): Promise<void> {
  if (window.loadPyodide) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${PYODIDE_INDEX_URL}pyodide.js`;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load Pyodide.'));
    document.head.appendChild(script);
  });
}

async function getPyodide(): Promise<Pyodide> {
  if (!pyodidePromise) {
    pyodidePromise = loadPyodideScript().then(() => {
      if (!window.loadPyodide) {
        throw new Error('Pyodide did not initialize.');
      }
      return window.loadPyodide({ indexURL: PYODIDE_INDEX_URL });
    });
  }
  return pyodidePromise;
}

export async function runOrbitPython(options: OrbitOptions): Promise<OrbitData> {
  const pyodide = await getPyodide();

  if (!sourceLoaded) {
    pyodide.runPython(orbitSource);
    sourceLoaded = true;
  }

  const duration = options.duration === null ? 'None' : options.duration;
  const source = `
import json
result = integrate(
    tangential_speed0=${options.tangentialSpeed0},
    r0=${options.r0},
    radial_speed0=${options.radialSpeed0},
    N=${options.N},
    duration=${duration},
)
json.dumps(result)
`;
  const result = pyodide.runPython(source);
  if (typeof result !== 'string') {
    throw new Error('Python returned an unexpected orbit result.');
  }
  return JSON.parse(result) as OrbitData;
}

export function toCartesianPoints(data: OrbitData): OrbitPoint[] {
  return data.radii.map((r, i) => ({
    x: r * Math.cos(data.angles[i]),
    y: r * Math.sin(data.angles[i]),
  }));
}
