import type { UnitIntelligence } from '../types';

// Resumo dos dados importados de uma unidade, usado como contexto da IA.
// Só soma o que existe; o que não foi importado volta como null.

const round = (n: number) => Math.round(n * 100) / 100;
const lastSource = (unit: UnitIntelligence, kind: 'agua' | 'residuos') =>
  unit.dataSources?.filter((s) => s.kind === kind).slice(-1)[0];

export function summarizeUnit(unit: UnitIntelligence) {
  const water = unit.consumptionHistory ?? [];
  const waste = unit.wasteHistory ?? [];

  const months = new Map<string, number>();
  for (const p of water) months.set(p.timestamp.slice(0, 7), (months.get(p.timestamp.slice(0, 7)) ?? 0) + p.value);
  const withTarget = water.filter((p) => p.expected !== undefined);
  const dates = (xs: { timestamp: string }[]) => xs.map((x) => x.timestamp).sort();

  // Material e unidade de medida juntos, para nunca somar kg com m³.
  const materials = new Map<string, { material: string; unidade: string; total: number; registros: number }>();
  for (const r of waste) {
    const key = `${r.material}|${r.unit}`;
    const m = materials.get(key) ?? { material: r.material, unidade: r.unit, total: 0, registros: 0 };
    m.total += r.quantity;
    m.registros += 1;
    materials.set(key, m);
  }

  return {
    water: water.length === 0 ? null : {
      registros: water.length,
      periodo: `${dates(water)[0]} a ${dates(water).slice(-1)[0]}`,
      unidade: lastSource(unit, 'agua')?.originalUnit ?? 'não informada',
      total: round(water.reduce((a, p) => a + p.value, 0)),
      ultimos_12_meses: [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([mes, v]) => ({ mes, consumo: round(v) })),
      comparacao_com_meta: withTarget.length === 0 ? null : {
        registros_com_meta: withTarget.length,
        consumo: round(withTarget.reduce((a, p) => a + p.value, 0)),
        meta: round(withTarget.reduce((a, p) => a + (p.expected ?? 0), 0)),
      },
    },
    waste: waste.length === 0 ? null : {
      registros: waste.length,
      periodo: `${dates(waste)[0]} a ${dates(waste).slice(-1)[0]}`,
      materiais: [...materials.values()].sort((a, b) => b.registros - a.registros).slice(0, 15).map((m) => ({ ...m, total: round(m.total) })),
      registros_com_documento: waste.filter((r) => r.document).length,
    },
  };
}

const count = (n: number) => `${n} ${n === 1 ? 'registro' : 'registros'}`;

/** Lista curta do que serviu de base, para mostrar junto da resposta. */
export function describeBasis(unit: UnitIntelligence, surveyDate?: string | null): string[] {
  const { water, waste } = summarizeUnit(unit);
  return [
    surveyDate ? `vistoria de ${new Date(surveyDate).toLocaleDateString('pt-BR')}` : '',
    water ? `${count(water.registros)} de água` : '',
    waste ? `${count(waste.registros)} de resíduos` : '',
  ].filter(Boolean);
}
