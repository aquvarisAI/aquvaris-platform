export interface TextPart { text: string; bold: boolean }
export interface TextLine { bullet: boolean; parts: TextPart[] }

/** Lê a marcação simples que a IA costuma usar (negrito, lista, título), sem HTML. */
export function parseAIText(text: string): TextLine[] {
  return text.split(/\r?\n/).map((raw) => {
    const heading = /^\s*#{1,6}\s+/.test(raw);
    const bullet = /^\s*[-*•]\s+/.test(raw);
    const line = raw.replace(/^\s*(#{1,6}|[-*•])\s+/, '');
    const parts = line
      .split(/(\*\*.+?\*\*)/)
      .filter(Boolean)
      .map((p) => {
        const bold = /^\*\*.+\*\*$/.test(p);
        return { text: (bold ? p.slice(2, -2) : p).replaceAll('**', ''), bold: bold || heading };
      })
      .filter((p) => p.text);
    return { bullet, parts };
  });
}
