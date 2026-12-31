import { afterEach, expect, test, vi } from 'vitest';
import orbitSource from '../python_sims/orbit.py?raw';

const options = { tangentialSpeed0: 300e3, r0: 7e3, radialSpeed0: 0, N: 3, duration: null };
const orbitData = {
  radii: [7000, 7100, 7200],
  angles: [0, 1, 2],
  period: 3,
  dt: 1,
  duration: 3,
  trajectory_type: 'ellipse',
};

function mockPyodide() {
  vi.resetModules();
  const loadPackagesFromImports = vi.fn<(source: string) => Promise<void>>().mockResolvedValue(undefined);
  const runPython = vi.fn((source: string) =>
    source.includes('orbit.integrate(**_opts)') ? JSON.stringify(orbitData) : undefined,
  );
  const set = vi.fn();
  const loadPyodide = vi.fn(async () => ({ loadPackagesFromImports, runPython, globals: { set } }));
  vi.stubGlobal('window', { loadPyodide });
  return { loadPackagesFromImports, runPython, set, loadPyodide };
}

afterEach(() => vi.unstubAllGlobals());

test('concurrent orbit calls wait for one package load and one module initialization', async () => {
  const { loadPackagesFromImports, runPython, set, loadPyodide } = mockPyodide();
  const packagesStarted = Promise.withResolvers<void>();
  const packagesReady = Promise.withResolvers<void>();
  loadPackagesFromImports.mockImplementation(() => {
    packagesStarted.resolve();
    return packagesReady.promise;
  });
  const { runOrbitPython } = await import('../src/lib/pyodide-orbit.ts');

  const first = runOrbitPython(options);
  const second = runOrbitPython({ ...options, duration: 2 });
  await packagesStarted.promise;
  expect(runPython).not.toHaveBeenCalled();
  packagesReady.resolve();

  expect(await Promise.all([first, second])).toEqual([orbitData, orbitData]);
  expect(loadPyodide).toHaveBeenCalledTimes(1);
  expect(loadPackagesFromImports).toHaveBeenCalledExactlyOnceWith(orbitSource);
  expect(runPython).toHaveBeenCalledTimes(3);
  expect(runPython).toHaveBeenNthCalledWith(1, expect.stringContaining("types.ModuleType('orbit')"));
  expect(set).toHaveBeenNthCalledWith(1, '_orbit_source', orbitSource);
  expect(set).toHaveBeenNthCalledWith(2, '_orbit_options', expect.stringContaining('"duration":null'));
  expect(set).toHaveBeenNthCalledWith(3, '_orbit_options', expect.stringContaining('"duration":2'));
});

test.each(['package loading', 'source execution'])('orbit initialization can retry after %s fails', async (stage) => {
  const { loadPackagesFromImports, runPython, loadPyodide } = mockPyodide();
  const error = new Error(`${stage} failed`);
  if (stage === 'package loading') {
    loadPackagesFromImports.mockRejectedValueOnce(error);
  } else {
    runPython.mockImplementationOnce(() => { throw error; });
  }
  const { runOrbitPython } = await import('../src/lib/pyodide-orbit.ts');

  await expect(runOrbitPython(options)).rejects.toBe(error);
  await expect(runOrbitPython(options)).resolves.toEqual(orbitData);
  expect(loadPyodide).toHaveBeenCalledTimes(1);
  expect(loadPackagesFromImports).toHaveBeenCalledTimes(2);
});
