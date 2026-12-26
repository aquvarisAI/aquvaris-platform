import type { EnvironmentalRisk } from '../types';

/** Respostas que entram na nota. null ou vazio = a pessoa ainda não respondeu. */
export interface ScoredAnswers {
  landscapeIntegrity: string;
  observedLeaks: boolean | null;
  waterPressure: 'LOW' | 'NORMAL' | 'HIGH' | null;
  segregationScore: string;
  hazardousWaste: boolean | null;
  mainGridStable: boolean | null;
  riskCategory: EnvironmentalRisk | null;
  liability: boolean | null;
}

export const percent = (v: string): number | null => {
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : null;
};

/** Medida opcional: em branco vira null, nunca zero. */
export const measure = (v: string): number | null => {
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) ? n : null;
};

/** O que falta responder para a nota existir, com a etapa onde está. */
export function missingAnswers(a: ScoredAnswers): { step: number; label: string }[] {
  return [
    { step: 2, label: 'Integridade da paisagem', ok: percent(a.landscapeIntegrity) !== null },
    { step: 3, label: 'Vazamento', ok: a.observedLeaks !== null },
    { step: 3, label: 'Pressão da água', ok: a.waterPressure !== null },
    { step: 4, label: 'Separação dos resíduos', ok: percent(a.segregationScore) !== null },
    { step: 4, label: 'Resíduos perigosos', ok: a.hazardousWaste !== null },
    { step: 5, label: 'Rede elétrica', ok: a.mainGridStable !== null },
    { step: 6, label: 'Nível de risco', ok: a.riskCategory !== null },
    { step: 6, label: 'Passivo ambiental', ok: a.liability !== null },
  ].filter((x) => !x.ok).map(({ step, label }) => ({ step, label }));
}
