import orbitSource from '../../python_sims/orbit.py?raw';

export { orbitSource };

interface Pyodide {
  loadPackagesFromImports: (source: string) => Promise<void>;
  runPython: (source: string) => unknown;
  globals: { set: (name: string, value: unknown) => void };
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

const MU = 6.67e-11 * 5.97e24;
const PYODIDE_VERSION = '0.27.7';
const PYODIDE_INDEX_URL =
  `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
let pyodidePromise: Promise<Pyodide> | null = null;
let orbitReadyPromise: Promise<Pyodide> | null = null;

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
    }).catch(error => {
      pyodidePromise = null;
      throw error;
    });
  }
  return pyodidePromise;
}

function getOrbitPyodide(): Promise<Pyodide> {
  if (!orbitReadyPromise) {
    orbitReadyPromise = getPyodide().then(async pyodide => {
      await pyodide.loadPackagesFromImports(orbitSource);
      // Keep the orbit source in its own module namespace.
      pyodide.globals.set('_orbit_source', orbitSource);
      pyodide.runPython(`
import json, types
orbit = types.ModuleType('orbit')
exec(compile(_orbit_source, 'orbit.py', 'exec'), orbit.__dict__)
del _orbit_source
`);
      return pyodide;
    }).catch(error => {
      orbitReadyPromise = null;
      throw error;
    });
  }
  return orbitReadyPromise;
}

export function isEllipticalOrbit({ tangentialSpeed0, r0, radialSpeed0 }: Pick<
  OrbitOptions, 'tangentialSpeed0' | 'r0' | 'radialSpeed0'
>): boolean {
  if (!Number.isFinite(tangentialSpeed0) || !Number.isFinite(radialSpeed0) || !Number.isFinite(r0) || r0 <= 0) {
    return false;
  }
  return 0.5 * (radialSpeed0 ** 2 + tangentialSpeed0 ** 2) - MU / r0 < 0;
}

function formatPyodideError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (!message.includes('Traceback (most recent call last):')) {
    return error instanceof Error ? error : new Error(message);
  }

  const traceback = message.trimEnd();
  const lastLine = traceback.slice(traceback.lastIndexOf('\n') + 1).trim();
  return new Error(lastLine.replace(/^ValueError: /, ''));
}

export async function runOrbitPython(options: OrbitOptions): Promise<OrbitData> {
  if (!Number.isFinite(options.tangentialSpeed0) || options.tangentialSpeed0 < 0) {
    throw new Error('Initial tangential speed must be finite and non-negative.');
  }
  if (!Number.isFinite(options.r0) || options.r0 <= 0) {
    throw new Error('Initial radius must be finite and positive.');
  }
  if (!Number.isFinite(options.radialSpeed0)) {
    throw new Error('Initial radial speed must be finite.');
  }
  if (!Number.isInteger(options.N) || options.N < 3) {
    throw new Error('Steps must be a whole number of at least 3.');
  }
  if (options.duration !== null && (!Number.isFinite(options.duration) || options.duration <= 0)) {
    throw new Error('Duration must be finite and positive.');
  }

  const pyodide = await getOrbitPyodide();

  pyodide.globals.set('_orbit_options', JSON.stringify({
    tangential_speed0: options.tangentialSpeed0,
    r0: options.r0,
    radial_speed0: options.radialSpeed0,
    N: options.N,
    duration: options.duration,
  }));
  let result: unknown;
  try {
    result = pyodide.runPython(`
_opts = json.loads(_orbit_options)
del _orbit_options
json.dumps(orbit.integrate(**_opts))
`);
  } catch (error) {
    throw formatPyodideError(error);
  }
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
