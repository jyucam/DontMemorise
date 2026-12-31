import { Fragment, memo } from 'react';
import type { ReactNode } from 'react';
import { tokenizeRichText } from '../lib/rich-text';
import type { RichTextToken } from '../lib/rich-text';
import { MathFormula } from './MathFormula';

function renderTokens(tokens: RichTextToken[]): ReactNode {
  return tokens.map((token, index) => {
    switch (token.type) {
      case 'text': return <Fragment key={index}>{token.value}</Fragment>;
      case 'math': return <MathFormula key={index} math={token.value} />;
      case 'bold': return <strong key={index}>{renderTokens(token.children)}</strong>;
      case 'sub': return <sub key={index}>{renderTokens(token.children)}</sub>;
    }
  });
}

export const RichText = memo(function RichText({ text }: { text: string }) {
  return renderTokens(tokenizeRichText(text));
});
