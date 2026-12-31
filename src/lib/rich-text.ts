type Format = 'bold' | 'sub';

export type RichTextToken =
  | { type: 'text'; value: string }
  | { type: 'math'; value: string }
  | { type: Format; children: RichTextToken[] };

const openings = { bold: '**', sub: '<sub>' };

function appendText(tokens: RichTextToken[], value: string) {
  if (!value) return;
  const last = tokens.at(-1);
  if (last?.type === 'text') last.value += value;
  else tokens.push({ type: 'text', value });
}

// As in KaTeX auto-render, a delimiter inside a TeX group or escape isn't a closing delimiter.
function findMathEnd(source: string, start: number): number {
  let depth = 0;
  for (let index = start; index < source.length; index++) {
    if (depth <= 0 && source.startsWith('$$', index)) return index;
    if (source[index] === '\\') index++;
    else if (source[index] === '{') depth++;
    else if (source[index] === '}') depth--;
  }
  return -1;
}

// Only these three constructs become tokens; everything else is plain text, never HTML.
export function tokenizeRichText(source: string): RichTextToken[] {
  const result: RichTextToken[] = [];
  const stack: { type: Format; children: RichTextToken[] }[] = [];
  let index = 0;
  let textStart = 0;
  while (index < source.length) {
    const frame = stack.at(-1);
    const tokens = frame?.children ?? result;
    if (source.startsWith('$$', index)) {
      const end = findMathEnd(source, index + 2);
      if (end > index + 2) {
        appendText(tokens, source.slice(textStart, index));
        tokens.push({ type: 'math', value: source.slice(index + 2, end) });
        index = textStart = end + 2;
      } else {
        index = end === index + 2 ? end + 2 : index + 2;
      }
      continue;
    }

    const bold = source.startsWith('**', index);
    const closing = frame?.type === 'bold' && bold ? '**'
      : frame?.type === 'sub' && source.startsWith('</sub>', index) ? '</sub>' : null;
    const opening = bold ? 'bold' : source.startsWith('<sub>', index) ? 'sub' : null;
    if (frame && closing) {
      appendText(tokens, source.slice(textStart, index));
      stack.pop();
      const parent = stack.at(-1)?.children ?? result;
      if (tokens.length) parent.push(frame);
      else appendText(parent, openings[frame.type] + closing);
      index = textStart = index + closing.length;
    } else if (opening) {
      appendText(tokens, source.slice(textStart, index));
      stack.push({ type: opening, children: [] });
      index = textStart = index + openings[opening].length;
    } else {
      index++;
    }
  }

  appendText(stack.at(-1)?.children ?? result, source.slice(textStart));
  while (stack.length) {
    const frame = stack.pop()!;
    const parent = stack.at(-1)?.children ?? result;
    appendText(parent, openings[frame.type]);
    for (const token of frame.children) {
      if (token.type === 'text') appendText(parent, token.value);
      else parent.push(token);
    }
  }
  return result;
}
