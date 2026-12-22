import React, { useMemo, useState } from 'react';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import readXlsxFile from 'read-excel-file';
import { FileSpreadsheet, X, Loader2, CheckCircle2 } from 'lucide-react';
import { db } from '../lib/firebase';
import { UnitIntelligence, DataSource } from '../types';
import { parseCsv, buildSeries, guessColumns, MAX_POINTS, type RawTable } from '../lib/importData';

interface Props {
  units: UnitIntelligence[];
  initialUnitId?: string;
  onClose: () => void;
}

export function ImportData({ units, initialUnitId, onClose }: Props) {
  const [unitId, setUnitId] = useState(initialUnitId ?? units[0]?.id ?? '');
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState<RawTable | null>(null);
  const [cols, setCols] = useState({ date: 0, value: 1, expected: -1 });
  const [unitLabel, setUnitLabel] = useState<'m³' | 'L'>('m³');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const result = useMemo(() => (table ? buildSeries(table, cols) : null), [table, cols]);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null); setTable(null); setState('idle');
    if (!file) return;
    setFileName(file.name);
    try {
      let t: RawTable;
      if (/\.(xlsx)$/i.test(file.name)) {
        const rows = await readXlsxFile(file);
        const [h = [], ...rest] = rows;
        t = { headers: h.map(v => String(v ?? '').trim()), rows: rest as unknown[][] };
      } else if (/\.(csv|txt)$/i.test(file.name)) {
        t = parseCsv(await file.text());
      } else {
        setError('Use um arquivo .xlsx ou .csv. Planilhas .xls antigas: salve como .xlsx antes.');
        return;
      }
      if (t.headers.length < 2 || t.rows.length === 0) {
        setError('A planilha precisa de uma linha de cabeçalho e pelo menos uma linha de dados.');
        return;
      }
      setTable(t);
      setCols(guessColumns(t.headers));
    } catch (err) {
      console.error('[Aquvaris] Leitura da planilha falhou:', err);
      setError('Não foi possível ler este arquivo.');
    }
  };

  const save = async () => {
    if (!result || !unitId) return;
    setState('saving'); setError(null);
    try {
      const factor = unitLabel === 'L' ? 0.001 : 1; // guarda tudo em m³
      const history = result.points.slice(-MAX_POINTS).map(p => ({
        timestamp: p.timestamp,
        value: +(p.value * factor).toFixed(4),
        ...(p.expected !== undefined ? { expected: +(p.expected * factor).toFixed(4) } : {}),
        sourceRow: p.sourceRow,
      }));
      const source: DataSource = {
        kind: 'agua',
        fileName: fileName.slice(0, 200),
        importedAt: new Date().toISOString(),
        rowsUsed: history.length,
        rowsSkipped: result.skipped.length,
        dateColumn: table!.headers[cols.date] ?? '',
        valueColumn: table!.headers[cols.value] ?? '',
        originalUnit: unitLabel,
        period: history.length ? `${history[0].timestamp} a ${history[history.length - 1].timestamp}` : '',
      };
      await updateDoc(doc(db, 'units', unitId), {
        consumptionHistory: history,
        dataSources: arrayUnion(source),
      });
      setState('saved');
    } catch (err) {
      console.error('[Aquvaris] Importação falhou:', err);
      setError('Não foi possível salvar. Confira se você tem acesso a esta unidade.');
      setState('idle');
    }
  };

  const sel = 'w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm text-white';
  const label = 'space-y-1.5 text-[10px] font-mono uppercase tracking-widest text-slate-400';

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-[#080C14]/90 p-4 pt-10 backdrop-blur-md">
      <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#0F172A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/5 p-6">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="text-emerald-400" aria-hidden="true" />
            <div>
              <h2 className="font-bold">Importar consumo de água</h2>
              <p className="text-xs text-slate-400">Planilha .xlsx ou .csv com uma coluna de data e uma de consumo</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"><X size={18} /></button>
        </div>

        {state === 'saved' ? (
          <div className="space-y-4 p-6">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4" role="status">
              <CheckCircle2 className="shrink-0 text-emerald-400" aria-hidden="true" />
              <p className="text-sm text-emerald-100">
                {Math.min(result?.points.length ?? 0, MAX_POINTS)} medições importadas de {fileName}. O painel de Consumo Hídrico já mostra os dados, com a origem registrada.
              </p>
            </div>
            <button onClick={onClose} className="w-full rounded-lg bg-emerald-500 py-2.5 font-semibold text-[#04140D]">Fechar</button>
          </div>
        ) : (
          <div className="space-y-5 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Unidade
                <select className={sel} value={unitId} onChange={e => setUnitId(e.target.value)}>
                  {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
              <label className={label}>Arquivo
                <input type="file" accept=".xlsx,.csv,.txt" onChange={onFile} className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white" />
              </label>
            </div>

            {table && (
              <>
                <div className="grid gap-4 sm:grid-cols-4">
                  <label className={label}>Coluna de data
                    <select className={sel} value={cols.date} onChange={e => setCols({ ...cols, date: +e.target.value })}>
                      {table.headers.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}
                    </select>
                  </label>
                  <label className={label}>Coluna de consumo
                    <select className={sel} value={cols.value} onChange={e => setCols({ ...cols, value: +e.target.value })}>
                      {table.headers.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}
                    </select>
                  </label>
                  <label className={label}>Meta (opcional)
                    <select className={sel} value={cols.expected} onChange={e => setCols({ ...cols, expected: +e.target.value })}>
                      <option value={-1}>Sem meta</option>
                      {table.headers.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}
                    </select>
                  </label>
                  <label className={label}>Unidade do arquivo
                    <select className={sel} value={unitLabel} onChange={e => setUnitLabel(e.target.value as 'm³' | 'L')}>
                      <option value="m³">m³</option>
                      <option value="L">litros</option>
                    </select>
                  </label>
                </div>

                {result && (
                  <div className="space-y-3">
                    <p className="text-sm text-slate-300">
                      <strong className="text-white">{result.points.length}</strong> linhas válidas
                      {result.skipped.length > 0 && <>, <strong className="text-amber-300">{result.skipped.length}</strong> descartadas</>}
                      {result.points.length > MAX_POINTS && <> (serão guardadas as {MAX_POINTS} mais recentes)</>}.
                    </p>
                    {result.points.length > 0 && (
                      <div className="overflow-x-auto rounded-xl border border-white/5">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-white/5 text-slate-400">
                            <tr><th className="px-3 py-2">Linha</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Consumo ({unitLabel})</th><th className="px-3 py-2">Meta</th></tr>
                          </thead>
                          <tbody>
                            {result.points.slice(0, 5).map(p => (
                              <tr key={p.sourceRow} className="border-t border-white/5">
                                <td className="px-3 py-1.5 font-mono text-slate-500">{p.sourceRow}</td>
                                <td className="px-3 py-1.5">{p.timestamp.split('-').reverse().join('/')}</td>
                                <td className="px-3 py-1.5">{p.value.toLocaleString('pt-BR')}</td>
                                <td className="px-3 py-1.5">{p.expected?.toLocaleString('pt-BR') ?? '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {result.skipped.length > 0 && (
                      <p className="text-xs text-amber-200/80">
                        Descartadas: {result.skipped.slice(0, 5).map(s => `linha ${s.row} (${s.reason})`).join('; ')}{result.skipped.length > 5 ? '…' : ''}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {error && <p className="text-sm text-red-300" role="alert">{error}</p>}

            <p className="text-xs text-slate-500">
              A importação substitui o histórico de consumo desta unidade. O nome do arquivo, as colunas usadas e o número de cada linha ficam registrados.
            </p>

            <button
              onClick={save}
              disabled={!result || result.points.length === 0 || !unitId || state === 'saving'}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 font-semibold text-[#04140D] hover:bg-emerald-400 disabled:opacity-40"
            >
              {state === 'saving' && <Loader2 className="animate-spin" size={18} aria-hidden="true" />}
              Importar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
