import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/firebase', () => ({ auth: {} }));
import { calculatePredictiveScore, surveyForAI } from '../src/services/geminiService';
import { EnvironmentalRisk, type TechnicalSurvey } from '../src/types';

// Mesmos nomes de campo que o formulário de vistoria grava.
const survey = (): TechnicalSurvey => ({
  unitId: '1', inspectorId: 'u', timestamp: '2026-12-26T00:00:00Z',
  territorial: { occupiedArea: 1000, landscapeIntegrity: 100 },
  hydric: { meterReading: 0, observedLeaks: false, waterPressure: 'NORMAL' },
  waste: { volumeKG: 0, segregationScore: 100, hazardousWaste: false },
  energy: { kwhReading: 0, peakDemand: 0, mainGridStable: true },
  risk: { environmentalLiability: false, riskCategory: EnvironmentalRisk.LOW, riskDetails: '' },
});
const cases: [string, (s: TechnicalSurvey) => void, number][] = [
  ['sem problemas', () => {}, 100],
  ['passivo ambiental', (s) => { s.risk.environmentalLiability = true; }, 93],        // 100 - 25×0,30
  ['resíduo perigoso', (s) => { s.waste.hazardousWaste = true; }, 94],                // 100 - 30×0,20
  ['rede instável', (s) => { s.energy.mainGridStable = false; }, 97],                 // 100 - 20×0,15
  ['paisagem em 50%', (s) => { s.territorial.landscapeIntegrity = 50; }, 95],         // 100 - 50×0,10
  ['paisagem em 0%', (s) => { s.territorial.landscapeIntegrity = 0; }, 90],
  ['pressão baixa', (s) => { s.hydric.waterPressure = 'LOW'; }, 96],                  // 100 - 15×0,25
];

describe('pontuação da vistoria', () => {
  it.each(cases)('%s', (_n, change, total) => {
    const s = survey(); change(s);
    expect(calculatePredictiveScore(s).total).toBe(total);
  });
  it('todos juntos', () => {
    const s = survey(); cases.forEach(([, c]) => c(s)); s.territorial.landscapeIntegrity = 50;
    expect(calculatePredictiveScore(s).total).toBe(75);
  });
});

describe('vistoria enviada para a IA', () => {
  it('vai em português, sem código, foto nem identificação', () => {
    const s = survey();
    Object.assign(s, { id: 'abc', evidenceImages: ['foto'], hydric: { meterReading: null, observedLeaks: true, waterPressure: 'LOW' } });
    const sent = surveyForAI(s);
    expect(sent).toMatchObject({ 'vazamento visível': 'sim', 'pressão da água': 'baixa', 'leitura do hidrômetro': 'não informado', 'resíduos perigosos': 'não', 'nível de risco observado': 'baixo' });
    expect(JSON.stringify(sent)).not.toMatch(/null|true|false|LOW|observedLeaks|foto|"u"|abc/);
  });
  it('zero medido não vira "não informado"', () => {
    expect(surveyForAI(survey())['leitura do hidrômetro']).toBe(0);
  });
});
