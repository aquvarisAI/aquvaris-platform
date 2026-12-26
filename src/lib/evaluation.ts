import { EnvironmentalRisk, type UnitIntelligence } from '../types';

// Nota e cor de risco de uma unidade. Toda tela usa estas funções, para a mesma
// unidade nunca aparecer com cores diferentes.

const ORDER = [EnvironmentalRisk.LOW, EnvironmentalRisk.MEDIUM, EnvironmentalRisk.HIGH, EnvironmentalRisk.CRITICAL];

export function riskFromScore(score: number): EnvironmentalRisk {
  if (score >= 80) return EnvironmentalRisk.LOW;
  if (score >= 60) return EnvironmentalRisk.MEDIUM;
  if (score >= 40) return EnvironmentalRisk.HIGH;
  return EnvironmentalRisk.CRITICAL;
}

/** Risco final da vistoria: o da nota, nunca mais brando que o marcado por quem vistoriou. */
export function finalRisk(score: number, declared: EnvironmentalRisk): EnvironmentalRisk {
  const byScore = riskFromScore(score);
  return ORDER.indexOf(declared) > ORDER.indexOf(byScore) ? declared : byScore;
}

type Scored = Pick<UnitIntelligence, 'currentScore' | 'risk' | 'lastSurveyAt'>;

/**
 * Nota e risco, ou null se a unidade ainda não foi avaliada.
 * Unidades antigas não têm lastSurveyAt: 100 era o valor de cadastro, então conta como
 * não avaliada; qualquer outra nota veio de vistoria e a cor sai da própria nota.
 */
export function evaluationOf(unit: Scored): { score: number; risk: EnvironmentalRisk } | null {
  if (unit.lastSurveyAt) return { score: unit.currentScore, risk: unit.risk };
  if (unit.currentScore === 100) return null;
  return { score: unit.currentScore, risk: riskFromScore(unit.currentScore) };
}

export const riskOf = (unit: Scored) => evaluationOf(unit)?.risk ?? null;
export const countRisk = (units: Scored[], ...risks: EnvironmentalRisk[]) =>
  units.filter((u) => { const r = riskOf(u); return r !== null && risks.includes(r); }).length;

/** Média só das unidades avaliadas; null se nenhuma foi. */
export function averageScore(units: Scored[]): number | null {
  const scores = units.map(evaluationOf).filter((e) => e !== null).map((e) => e.score);
  return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
}

/** Aparência de unidade sem vistoria: neutra, nunca verde. */
export const NOT_EVALUATED = {
  label: 'Sem avaliação',
  color: 'text-slate-400',
  bg: 'bg-slate-500/10',
  border: 'border-slate-500/30',
  pin: '#94A3B8',
  glow: 'shadow-slate-500/20',
};
