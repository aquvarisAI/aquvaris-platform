// Leitura de planilhas do cliente (CSV ou Excel) para séries de consumo.
// Regra: nada é inventado. Linha que não tem data ou número válido é descartada e contada.

export interface RawTable {
  headers: string[];
  rows: unknown[][];
}

export interface ParsedPoint {
  timestamp: string; // AAAA-MM-DD
  value: number;
  expected?: number;
  sourceRow: number; // número da linha na planilha (cabeçalho = linha 1)
}

export interface ParseResult {
  points: ParsedPoint[];
  skipped: { row: number; reason: string }[];
}

export const MAX_POINTS = 3000; // limite de tamanho do documento no Firestore

/** CSV brasileiro ou internacional: separador ; , ou tab, aspas opcionais. */
export function parseCsv(text: string): RawTable {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delim = [';', '\t', ','].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best, ';');

  const lines: string[][] = [];
  let field = '', row: string[] = [], inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuotes) {
      if (c === '"' && clean[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v.trim() !== '')) lines.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v.trim() !== '')) lines.push(row);

  const [headers = [], ...rows] = lines;
  return { headers: headers.map(h => h.trim()), rows };
}

/** Número em formato brasileiro (1.234,5) ou internacional (1,234.5 / 1234.5). */
export function parseNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.trim().replace(/\s/g, '').replace(/[^\d,.\-]/g, '');
  if (!s || !/\d/.test(s)) return null;
  const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // o separador que aparece por último é o decimal
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma > -1) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
};

/** Datas: Date do Excel, dd/mm/aaaa, aaaa-mm-dd, mm/aaaa (vira dia 1). */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) {
    return iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }
  if (typeof v !== 'string') return null;
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return iso(y, +m[2], +m[1]);
  }
  m = s.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m) return iso(+m[2], +m[1], 1);
  return null;
}

export function buildSeries(
  table: RawTable,
  cols: { date: number; value: number; expected?: number | null },
): ParseResult {
  const points: ParsedPoint[] = [];
  const skipped: ParseResult['skipped'] = [];
  table.rows.forEach((r, i) => {
    const row = i + 2;
    const date = parseDate(r[cols.date]);
    const value = parseNumber(r[cols.value]);
    if (!date) { skipped.push({ row, reason: 'data inválida ou vazia' }); return; }
    if (value === null) { skipped.push({ row, reason: 'valor não numérico ou vazio' }); return; }
    const p: ParsedPoint = { timestamp: date, value, sourceRow: row };
    if (cols.expected != null && cols.expected >= 0) {
      const e = parseNumber(r[cols.expected]);
      if (e !== null) p.expected = e;
    }
    points.push(p);
  });
  points.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return { points, skipped };
}

/** Sugere colunas pelos nomes do cabeçalho. */
export function guessColumns(headers: string[]) {
  const find = (re: RegExp) => headers.findIndex(h => re.test(h.toLowerCase()));
  const date = find(/data|date|dia|m[eê]s|per[ií]odo|compet/);
  const value = find(/consumo|volume|m3|m³|litro|valor|leitura|quantidade|qtd/);
  const expected = find(/meta|esperad|previst|target|or[cç]ad/);
  return {
    date: date >= 0 ? date : 0,
    value: value >= 0 ? value : Math.min(1, headers.length - 1),
    expected: expected >= 0 ? expected : -1,
  };
}
