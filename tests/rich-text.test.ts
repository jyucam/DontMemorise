import { expect, test } from 'vitest';
import { tokenizeRichText } from '../src/lib/rich-text.ts';

test('tokenizes text, bold, subscript and inline math in order', () => {
  expect(tokenizeRichText('A **vector** V<sub>H</sub>, $$V_H = V\\cos\\theta$$.')).toEqual([
    { type: 'text', value: 'A ' },
    { type: 'bold', children: [{ type: 'text', value: 'vector' }] },
    { type: 'text', value: ' V' },
    { type: 'sub', children: [{ type: 'text', value: 'H' }] },
    { type: 'text', value: ', ' },
    { type: 'math', value: 'V_H = V\\cos\\theta' },
    { type: 'text', value: '.' },
  ]);
});

test('supports math inside nested formatting and does not parse formatting in TeX', () => {
  expect(tokenizeRichText('**Vector<sub>$$A_H$$</sub> is $$A \\text{**literal** $$}$$**')).toEqual([
    { type: 'bold', children: [
      { type: 'text', value: 'Vector' },
      { type: 'sub', children: [{ type: 'math', value: 'A_H' }] },
      { type: 'text', value: ' is ' },
      { type: 'math', value: 'A \\text{**literal** $$}' },
    ] },
  ]);
  expect(tokenizeRichText('<sub>**$$x_1$$**</sub>')).toEqual([
    { type: 'sub', children: [{ type: 'bold', children: [{ type: 'math', value: 'x_1' }] }] },
  ]);
});

test('keeps empty or unmatched delimiters as text without losing valid later tokens', () => {
  expect(tokenizeRichText('')).toEqual([]);
  for (const input of ['**** <sub></sub> $$$$', 'missing **bold', 'missing <sub>sub', 'missing $$math', 'stray </sub>']) {
    expect(tokenizeRichText(input)).toEqual([{ type: 'text', value: input }]);
  }
  expect(tokenizeRichText('**not closed, but <sub>$$x$$</sub> is')).toEqual([
    { type: 'text', value: '**not closed, but ' },
    { type: 'sub', children: [{ type: 'math', value: 'x' }] },
    { type: 'text', value: ' is' },
  ]);
});

test('arbitrary tags and attributes stay text, even inside recognized formatting', () => {
  const html = '<img src=x onerror=alert(1)> <sub onclick="alert(1)">x</sub> &lt;script&gt;';
  expect(tokenizeRichText(`**${html}**<script>alert(1)</script>`)).toEqual([
    { type: 'bold', children: [{ type: 'text', value: html }] },
    { type: 'text', value: '<script>alert(1)</script>' },
  ]);
});
