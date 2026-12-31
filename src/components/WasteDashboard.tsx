import React, { useMemo, useState } from 'react';
import { Trash2, FileSpreadsheet, FileCheck2, CalendarRange, Layers } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { GlassCard } from './ui/GlassCard';
import { EmptyState } from './ui/DemoNotice';
import { ImportWaste } from './ImportWaste';
import { UnitIntelligence, WasteRecord } from '../types';
import { cn } from '../lib/utils';

interface WasteDashboardProps {
  units: UnitIntelligence[];
}

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const br = (iso: string) => iso.split('-').reverse().join('/');

/** Soma por material e unidade de medida, sem converter unidades entre si. */
function totals(records: WasteRecord[]) {
  const m = new Map<string, { material: string; unit: string; total: number; count: number; withDoc: number }>();
  for (const r of records) {
    const key = `${r.material}|${r.unit}`;
    const t = m.get(key) ?? { material: r.material, unit: r.unit, total: 0, count: 0, withDoc: 0 };
    t.total += r.quantity; t.count += 1; if (r.document) t.withDoc += 1;
    m.set(key, t);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

/**
 * A janela de importação fica fora do conteúdo: quando os dados chegam, o conteúdo
 * troca de tela vazia para painel, e a janela precisa continuar aberta com a confirmação.
 */
export function WasteDashboard(props: WasteDashboardProps) {
  const [importUnitId, setImportUnitId] = useState<string | null>(null);
  return (
    <>
      <WasteContent {...props} onImport={setImportUnitId} />
      {importUnitId && <ImportWaste units={props.units} initialUnitId={importUnitId} onClose={() => setImportUnitId(null)} />}
    </>
  );
}

function WasteContent({ units, onImport }: WasteDashboardProps & { onImport: (unitId: string) => void }) {
  const [pickedId, setPickedId] = useState<string | undefined>(units[0]?.id);
  const unit = units.find(u => u.id === pickedId) ?? units[0];
  const records = unit?.wasteHistory ?? [];
  const rows = useMemo(() => totals(records), [records]);

  if (!unit) {
    return (
      <EmptyState
        title="Ainda não há dados de resíduos"
        text="Cadastre uma obra ou unidade em Empresas e depois importe a planilha de resíduos dela."
      />
    );
  }

  const selector = units.length > 1 && (
    <select
      aria-label="Obra ou unidade"
      className="rounded-lg bg-white/5 border border-white/10 px-3 py-1.5 text-xs text-white"
      value={unit.id}
      onChange={e => setPickedId(e.target.value)}
    >
      {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
    </select>
  );

  const importButton = (
    <button onClick={() => onImport(unit.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-400 hover:bg-emerald-500/20">
      <FileSpreadsheet size={14} aria-hidden="true" /> Importar planilha
    </button>
  );

  if (records.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-md text-center space-y-4">
          <p className="text-base font-semibold text-white">{unit.name} ainda não tem registros de resíduos</p>
          <p className="text-sm text-slate-400">
            Importe a planilha que a equipe já usa (.xlsx ou .csv) com data, material e quantidade. Destino e número do MTR ou CDF são opcionais, mas viram evidência.
          </p>
          {selector && <div className="flex justify-center">{selector}</div>}
          <button onClick={() => onImport(unit.id)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 font-semibold text-[#04140D] hover:bg-emerald-400">
            <FileSpreadsheet size={18} aria-hidden="true" /> Importar planilha
          </button>
        </div>
      </div>
    );
  }

  const withDoc = records.filter(r => r.document).length;
  const docShare = Math.round((withDoc / records.length) * 100);
  const lastSource = unit.dataSources?.filter(s => s.kind === 'residuos').slice(-1)[0];
  // Gráfico só com a unidade de medida mais frequente, para não somar kg com m³.
  const mainUnit = rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.unit]: (acc[r.unit] ?? 0) + r.count }), {});
  const chartUnit = Object.entries(mainUnit).sort((a, b) => b[1] - a[1])[0]?.[0];
  const chartData = rows.filter(r => r.unit === chartUnit).map(r => ({ material: r.material, total: +r.total.toFixed(2) }));

  // Comparativo entre obras: mesma unidade de medida do gráfico.
  const byUnit = units
    .map(u => ({ name: u.name, total: (u.wasteHistory ?? []).filter(r => r.unit === chartUnit).reduce((a, r) => a + r.quantity, 0) }))
    .filter(u => u.total > 0);

  const kpis = [
    { label: 'Registros', value: fmt(records.length), sub: lastSource ? `${lastSource.rowsSkipped} linhas descartadas na importação` : 'importados', icon: Layers },
    { label: 'Período', value: `${br(records[0].timestamp)}`, sub: `até ${br(records[records.length - 1].timestamp)}`, icon: CalendarRange },
    { label: 'Materiais', value: String(new Set(records.map(r => r.material)).size), sub: rows.slice(0, 2).map(r => r.material).join(', '), icon: Trash2 },
    { label: 'Com MTR/CDF', value: `${docShare}%`, sub: `${withDoc} de ${records.length} registros`, icon: FileCheck2, alert: docShare < 100 },
  ];

  return (
    <div className="flex-1 overflow-auto p-8 space-y-8 scrollbar-hide">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Resíduos</h1>
          <p className="text-sm text-slate-400">Registros importados por obra ou unidade, com a origem de cada linha</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">{selector}{importButton}</div>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(k => (
          <GlassCard key={k.label} className="flex items-center gap-4">
            <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center bg-white/5 border border-white/10 shrink-0', k.alert ? 'text-amber-400' : 'text-emerald-400')}>
              <k.icon size={22} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">{k.label}</p>
              <p className={cn('text-2xl font-bold font-mono mt-0.5', k.alert ? 'text-amber-400' : 'text-white')}>{k.value}</p>
              <p className="text-[10px] text-slate-500 font-mono truncate">{k.sub}</p>
            </div>
          </GlassCard>
        ))}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <GlassCard className="xl:col-span-2 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-widest">Total por material — {unit.name} ({chartUnit})</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="material" tick={{ fill: '#94A3B8', fontSize: 11 }} />
              <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#0F172A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }} formatter={(v: number) => [`${fmt(v)} ${chartUnit}`, 'Total']} />
              <Bar dataKey="total" fill="#10B981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          {lastSource && (
            <p className="text-[10px] font-mono text-slate-500">
              Fonte: {lastSource.fileName} · {lastSource.rowsUsed} linhas usadas, {lastSource.rowsSkipped} descartadas · unidade: {lastSource.originalUnit} · importado em {new Date(lastSource.importedAt).toLocaleDateString('pt-BR')}
            </p>
          )}
        </GlassCard>

        <GlassCard className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-widest">Totais</h2>
          <table className="w-full text-xs">
            <thead className="text-slate-500"><tr><th className="text-left py-1">Material</th><th className="text-right py-1">Total</th><th className="text-right py-1">c/ doc.</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={`${r.material}|${r.unit}`} className="border-t border-white/5">
                  <td className="py-1.5">{r.material}</td>
                  <td className="py-1.5 text-right font-mono">{fmt(r.total)} {r.unit}</td>
                  <td className="py-1.5 text-right font-mono text-slate-400">{r.withDoc}/{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[10px] text-slate-500">Valores em unidades diferentes não são somados entre si.</p>
        </GlassCard>
      </section>

      {byUnit.length > 1 && (
        <GlassCard className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-widest">Comparativo entre obras ({chartUnit})</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={byUnit}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="name" tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#0F172A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }} formatter={(v: number) => [`${fmt(v)} ${chartUnit}`, 'Total']} />
              <Bar dataKey="total" fill="#3B82F6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </GlassCard>
      )}

      <GlassCard className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-widest">Registros ({records.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr><th className="py-2 pr-3">Data</th><th className="py-2 pr-3">Material</th><th className="py-2 pr-3 text-right">Quantidade</th><th className="py-2 pr-3">Destino</th><th className="py-2 pr-3">MTR / CDF</th><th className="py-2">Linha no arquivo</th></tr>
            </thead>
            <tbody>
              {records.slice(-100).reverse().map((r, i) => (
                <tr key={`${r.sourceRow}-${i}`} className="border-t border-white/5">
                  <td className="py-1.5 pr-3">{br(r.timestamp)}</td>
                  <td className="py-1.5 pr-3">{r.material}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{fmt(r.quantity)} {r.unit}</td>
                  <td className="py-1.5 pr-3 text-slate-300">{r.destination ?? '—'}</td>
                  <td className={cn('py-1.5 pr-3', r.document ? 'text-slate-300' : 'text-amber-300')}>{r.document ?? 'sem documento'}</td>
                  <td className="py-1.5 font-mono text-slate-500">{r.sourceRow}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {records.length > 100 && <p className="text-[10px] text-slate-500">Mostrando os 100 mais recentes.</p>}
      </GlassCard>
    </div>
  );
}
