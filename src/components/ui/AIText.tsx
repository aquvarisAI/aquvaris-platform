import React from 'react';
import { parseAIText } from '../../lib/aiText';

/** Resposta da IA com negrito e listas, sem mostrar os asteriscos. */
export function AIText({ text }: { text: string }) {
  return (
    <>
      {parseAIText(text).map((line, i) => (
        <span key={i} className={line.bullet ? 'block pl-4 -indent-3' : 'block min-h-3'}>
          {line.bullet && '• '}
          {line.parts.map((p, j) => (p.bold ? <strong key={j} className="text-white">{p.text}</strong> : <React.Fragment key={j}>{p.text}</React.Fragment>))}
        </span>
      ))}
    </>
  );
}
