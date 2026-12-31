import { describe, expect, it } from 'vitest';
import { compareWithTarget, leakFromSurveys } from '../src/lib/water';
import { parseAIText } from '../src/lib/aiText';
import type { TechnicalSurvey } from '../src/types';

const p = (value: number, expected?: number) => ({ timestamp: '2026-01-01', value, ...(expected === undefined ? {} : { expected }) });
const survey = (timestamp: string, observedLeaks: boolean | null) => ({ timestamp, hydric: { observedLeaks } }) as TechnicalSurvey;

describe('consumo contra a meta', () => {
  it('usa só os registros com meta', () => {
    expect(compareWithTarget([p(110, 100), p(500)])).toEqual({ records: 1, complete: false, consumption: 110, target: 100, deviation: 10 });
  });
  it('confere com a planilha de teste', () => {
    const months = [310, 295, 322, 288, 301, 275, 268, 340, 455, 330, 312, 298].map((v) => p(v, 300));
    expect(compareWithTarget(months)).toMatchObject({ complete: true, consumption: 3794, target: 3600, deviation: 5.4 });
  });
  it('sem meta ou com meta zero não inventa desvio', () => {
    expect(compareWithTarget([p(10)])).toBeNull();
    expect(compareWithTarget([])).toBeNull();
    expect(compareWithTarget([p(10, 0)])?.deviation).toBeNull();
  });
});

describe('vazamento nas vistorias', () => {
  it('sem resposta é não avaliado, nunca normal', () => {
    expect(leakFromSurveys([])).toBeNull();
    expect(leakFromSurveys([survey('2026-12-30', null)])).toBeNull();
  });
  it('vale a resposta mais recente, com a data dela', () => {
    expect(leakFromSurveys([survey('2026-10-01', false), survey('2026-12-30', true), survey('2026-12-31', null)])).toEqual({ leak: true, date: '2026-12-30' });
  });
});

describe('texto da IA', () => {
  const plain = (t: string) => parseAIText(t).map((l) => l.parts.map((x) => x.text).join('')).join('\n');
  it('negrito e lista sem asteriscos', () => {
    expect(parseAIText('- **Consumo total:** 3.794 m³.')).toEqual([{ bullet: true, parts: [{ text: 'Consumo total:', bold: true }, { text: ' 3.794 m³.', bold: false }] }]);
  });
  it('não perde números, sinais nem linhas', () => {
    expect(plain('## Resumo\n\n* item\n-5% e 2 * 3\n**aberto')).toBe('Resumo\n\nitem\n-5% e 2 * 3\naberto');
  });
});
