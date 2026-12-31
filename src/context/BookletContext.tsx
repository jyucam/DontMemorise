import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { parseBookletReferenceData } from '../lib/booklet-data';
import { parseDefinitionsData, parseEquationsData } from '../lib/cards';

type DataState<T> = { status: 'pending' | 'error' } | { status: 'ready'; data: T };

function useCachedJson<T>(file: string, parse: (data: unknown) => T) {
  const [state, setState] = useState<DataState<T>>({ status: 'pending' });
  const request = useRef<Promise<void> | null>(null);
  const load = useCallback(() => {
    // Reuse in-flight and successful requests; let a later load retry a failure.
    if (request.current) return;
    setState({ status: 'pending' });
    request.current = fetch(`./${file}`).then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }).then(data => {
      setState({ status: 'ready', data: parse(data) });
    }).catch(error => {
      request.current = null;
      console.error(`Unable to load ${file}:`, error);
      setState({ status: 'error' });
    });
  }, [file, parse]);
  return { state, load };
}

function useBookletState() {
  const [invoker, setInvoker] = useState<HTMLElement | null>(null);
  const openBooklet = useCallback((button: HTMLElement) => setInvoker(current => current ?? button), []);
  const closeBooklet = useCallback(() => setInvoker(null), []);
  const { key } = useLocation();
  useLayoutEffect(closeBooklet, [key, closeBooklet]);
  const equations = useCachedJson('equations.json', parseEquationsData);
  const definitions = useCachedJson('definitions.json', parseDefinitionsData);
  const reference = useCachedJson('booklet-reference.json', parseBookletReferenceData);
  return { invoker, openBooklet, closeBooklet, equations, definitions, reference };
}

const BookletContext = createContext<ReturnType<typeof useBookletState>>(null!);

export function BookletProvider({ children }: { children: ReactNode }) {
  return <BookletContext.Provider value={useBookletState()}>{children}</BookletContext.Provider>;
}

export const useBooklet = () => useContext(BookletContext);
