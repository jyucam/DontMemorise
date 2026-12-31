import katex from 'katex';
import 'katex/dist/katex.min.css';
import { memo } from 'react';

export const MathFormula = memo(function MathFormula({ math, displayMode = false }: { math: string; displayMode?: boolean }) {
  const html = katex.renderToString(math, { displayMode, throwOnError: false, trust: false });
  const Element = displayMode ? 'div' : 'span';
  return <Element dangerouslySetInnerHTML={{ __html: html }} />;
});
