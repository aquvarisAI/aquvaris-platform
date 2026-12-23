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

// ── Resíduos ────────────────────────────────────────────────────────────────

export interface ParsedWaste {
  timestamp: string;
  material: string;
  quantity: number;
  unit: string;
  destination?: string;
  document?: string;
  sourceRow: number;
}

export interface WasteColumns {
  date: number;
  material: number;
  quantity: number;
  unit: number;          // -1 = usar a unidade fixa
  destination: number;   // -1 = sem coluna
  document: number;      // -1 = sem coluna
}

const cell = (v: unknown) => (v == null ? '' : String(v).trim());

/** Normaliza nomes de material para agrupar "Madeira", "MADEIRA " e "madeira". */
export function normalizeMaterial(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : '';
}

export function buildWaste(table: RawTable, cols: WasteColumns, fixedUnit: string):
  { points: ParsedWaste[]; skipped: { row: number; reason: string }[] } {
  const points: ParsedWaste[] = [];
  const skipped: { row: number; reason: string }[] = [];
  table.rows.forEach((r, i) => {
    const row = i + 2;
    const date = parseDate(r[cols.date]);
    const material = normalizeMaterial(cell(r[cols.material]));
    const quantity = parseNumber(r[cols.quantity]);
    const unit = cols.unit >= 0 ? cell(r[cols.unit]).toLowerCase() : fixedUnit;
    if (!date) { skipped.push({ row, reason: 'data inválida ou vazia' }); return; }
    if (!material) { skipped.push({ row, reason: 'material vazio' }); return; }
    if (quantity === null) { skipped.push({ row, reason: 'quantidade não numérica ou vazia' }); return; }
    if (!unit) { skipped.push({ row, reason: 'unidade de medida vazia' }); return; }
    const p: ParsedWaste = { timestamp: date, material: material.slice(0, 80), quantity, unit: unit.slice(0, 12), sourceRow: row };
    if (cols.destination >= 0 && cell(r[cols.destination])) p.destination = cell(r[cols.destination]).slice(0, 120);
    if (cols.document >= 0 && cell(r[cols.document])) p.document = cell(r[cols.document]).slice(0, 80);
    points.push(p);
  });
  points.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return { points, skipped };
}

export function guessWasteColumns(headers: string[]): WasteColumns {
  const find = (re: RegExp) => headers.findIndex(h => re.test(h.toLowerCase()));
  const date = find(/data|date|dia|m[eê]s|per[ií]odo/);
  const material = find(/material|res[ií]duo|tipo|classe|descri/);
  const quantity = find(/quantidade|qtd|peso|massa|volume|kg|tonelada/);
  return {
    date: date >= 0 ? date : 0,
    material: material >= 0 ? material : Math.min(1, headers.length - 1),
    quantity: quantity >= 0 ? quantity : Math.min(2, headers.length - 1),
    unit: find(/^unid|unidade|medida/),
    destination: find(/destin|receptor|empresa destino|transportador/),
    document: find(/mtr|cdf|documento|manifesto|nota/),
  };
}
