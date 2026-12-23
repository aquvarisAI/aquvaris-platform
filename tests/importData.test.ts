import { describe, it, expect } from 'vitest';
import { parseCsv, parseNumber, parseDate, buildSeries, guessColumns, buildWaste, guessWasteColumns, normalizeMaterial } from '../src/lib/importData';

describe('leitura de números e datas', () => {
  it('números BR e internacionais', () => {
    expect(parseNumber('1.234,5')).toBe(1234.5);
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('12,7 m³')).toBe(12.7);
    expect(parseNumber('1.234.567')).toBe(1234567);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });
  it('datas', () => {
    expect(parseDate('05/03/2026')).toBe('2026-03-05');
    expect(parseDate('2026-03-05')).toBe('2026-03-05');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('03/2026')).toBe('2026-03-01');
    expect(parseDate(new Date(Date.UTC(2026, 0, 9)))).toBe('2026-01-09');
  });
});

describe('água', () => {
  it('descarta linhas inválidas e guarda a linha de origem', () => {
    const t = parseCsv('\uFEFFData;Consumo (m³);Meta\n01/02/2026;"1.200,5";1000\n02/02/2026;;1000\nxx;3;1\n31/01/2026;900;1000\n');
    const g = guessColumns(t.headers);
    expect(g).toEqual({ date: 0, value: 1, expected: 2 });
    const r = buildSeries(t, g);
    expect(r.points.map(p => p.timestamp)).toEqual(['2026-01-31', '2026-02-01']);
    expect(r.points[1]).toMatchObject({ value: 1200.5, sourceRow: 2 });
    expect(r.skipped.map(s => s.row)).toEqual([3, 4]);
  });
});

describe('resíduos', () => {
  it('agrupa nomes de material e descarta linhas incompletas', () => {
    const w = parseCsv('Data;Material;Quantidade;Unidade;Destino;MTR\n05/11/2026;MADEIRA ;1.250,5;kg;Reciclador X;MTR 123\n06/11/2026;PVC;;kg;;\n07/11/2026;;3;kg;;\n08/11/2026;Pvc;2;t;;\n');
    const g = guessWasteColumns(w.headers);
    expect(g).toEqual({ date: 0, material: 1, quantity: 2, unit: 3, destination: 4, document: 5 });
    const r = buildWaste(w, g, 'kg');
    expect(r.points).toHaveLength(2);
    expect(r.points[0]).toMatchObject({ material: 'Madeira', quantity: 1250.5, document: 'MTR 123', sourceRow: 2 });
    expect(r.points[1]).toMatchObject({ material: 'Pvc', unit: 't' });
    expect(r.skipped).toEqual([{ row: 3, reason: 'quantidade não numérica ou vazia' }, { row: 4, reason: 'material vazio' }]);
    expect(normalizeMaterial('  entulho   misto ')).toBe('Entulho misto');
  });
});
