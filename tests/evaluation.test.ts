import { describe, expect, it } from 'vitest';
import { averageScore, countRisk, evaluationOf, finalRisk, riskFromScore } from '../src/lib/evaluation';
import { measure, missingAnswers, percent, type ScoredAnswers } from '../src/lib/surveyAnswers';
import { EnvironmentalRisk as R } from '../src/types';

const unit = (currentScore: number, risk = R.LOW, lastSurveyAt?: string) => ({ currentScore, risk, lastSurveyAt });

describe('cor de risco', () => {
  it('segue a nota nos limites', () => {
    expect([80, 79, 60, 59, 40, 39, 0].map(riskFromScore)).toEqual([R.LOW, R.MEDIUM, R.MEDIUM, R.HIGH, R.HIGH, R.CRITICAL, R.CRITICAL]);
  });
  it('nunca é mais branda que o risco marcado em campo', () => {
    expect(finalRisk(95, R.HIGH)).toBe(R.HIGH);
    expect(finalRisk(45, R.LOW)).toBe(R.HIGH);
  });
  it('unidade recém-cadastrada não é avaliada; antiga com nota 40 não fica verde', () => {
    expect(evaluationOf(unit(100))).toBeNull();
    expect(evaluationOf(unit(40))?.risk).toBe(R.HIGH);
    expect(evaluationOf(unit(100, R.LOW, '2026-12-26'))).toEqual({ score: 100, risk: R.LOW });
  });
  it('média e contagem ignoram quem não foi avaliado', () => {
    const units = [unit(100), unit(50), unit(70, R.CRITICAL, '2026-12-26')];
    expect(averageScore(units)).toBe(60);
    expect(averageScore([unit(100)])).toBeNull();
    expect(countRisk(units, R.LOW)).toBe(0);
    expect(countRisk(units, R.HIGH, R.CRITICAL)).toBe(2);
  });
});

describe('respostas da vistoria', () => {
  const blank: ScoredAnswers = { landscapeIntegrity: '', observedLeaks: null, waterPressure: null, segregationScore: '', hazardousWaste: null, mainGridStable: null, riskCategory: null, liability: null };
  it('formulário vazio não tem nota', () => expect(missingAnswers(blank)).toHaveLength(8));
  it('"não" e zero são respostas', () => {
    expect(missingAnswers({ landscapeIntegrity: '0', observedLeaks: false, waterPressure: 'NORMAL', segregationScore: '0', hazardousWaste: false, mainGridStable: false, riskCategory: R.LOW, liability: false })).toEqual([]);
  });
  it('percentual fora da faixa não vale e medida em branco não vira zero', () => {
    expect([percent('101'), percent('-1'), percent(''), percent('0')]).toEqual([null, null, null, 0]);
    expect([measure(''), measure('0')]).toEqual([null, 0]);
  });
});
