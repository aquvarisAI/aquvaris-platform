import type { ConsumptionData, TechnicalSurvey } from '../types';

/**
 * Consumo contra a meta, só com os registros que têm meta.
 * Misturar meses com e sem meta faria o consumo parecer maior do que é.
 */
export function compareWithTarget(history: ConsumptionData[]) {
  const withTarget = history.filter((p) => p.expected !== undefined);
  if (withTarget.length === 0) return null;
  const consumption = withTarget.reduce((a, p) => a + p.value, 0);
  const target = withTarget.reduce((a, p) => a + (p.expected ?? 0), 0);
  return {
    records: withTarget.length,
    /** true quando todos os registros têm meta. */
    complete: withTarget.length === history.length,
    consumption,
    target,
    /** Diferença em %, com uma casa. null quando a meta soma zero. */
    deviation: target > 0 ? Math.round(((consumption - target) / target) * 1000) / 10 : null,
  };
}

/**
 * O que a vistoria mais recente que respondeu à pergunta diz sobre vazamento.
 * null = ninguém avaliou. A plataforma não detecta vazamento sozinha.
 */
export function leakFromSurveys(surveys: TechnicalSurvey[]): { leak: boolean; date: string } | null {
  const answered = surveys
    .filter((s) => typeof s.hydric?.observedLeaks === 'boolean')
    .sort((a, b) => (b.timestamp ?? '').localeCompare(a.timestamp ?? ''))[0];
  return answered ? { leak: answered.hydric.observedLeaks as boolean, date: answered.timestamp } : null;
}
