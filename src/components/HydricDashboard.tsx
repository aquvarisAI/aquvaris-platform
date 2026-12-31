import React, { useEffect, useState } from 'react';
import { Droplets, Target, TrendingDown, TrendingUp, AlertTriangle, Activity } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, ReferenceLine } from 'recharts';
import { motion } from 'motion/react';
import { GlassCard } from './ui/GlassCard';
import { UnitIntelligence } from '../types';
import { cn } from '../lib/utils';
import { compareWithTarget, leakFromSurveys } from '../lib/water';
import { fetchSurveysOfUnits } from '../lib/surveys';

interface HydricDashboardProps {
  units: UnitIntelligence[];
  /** Muda quando uma vistoria é aberta ou fechada, para o vazamento ser lido de novo. */
  refreshKey?: boolean;
}

import { EmptyState } from './ui/DemoNotice';
import { ImportData } from './ImportData';
import { FileSpreadsheet } from 'lucide-react';

type LeakState = { unitId: string; result: ReturnType<typeof leakFromSurveys>; failed: boolean };

const fmt = (n: number) => Math.round(n).toLocaleString('pt-BR');

/** O que mostrar sobre vazamento: só o que uma vistoria registrou. */
function leakCard(state: LeakState | null) {
  const neutral = { icon: Droplets, color: 'text-slate-400' };
  if (!state) return { ...neutral, value: '…', sub: 'Lendo vistorias' };
  if (state.failed) return { ...neutral, value: '—', sub: 'Não foi possível ler as vistorias' };
  if (!state.result) return { ...neutral, value: 'Não avaliado', sub: 'Nenhuma vistoria respondeu' };
  const sub = `Vistoria de ${new Date(state.result.date).toLocaleDateString('pt-BR')}`;
  return state.result.leak
    ? { icon: AlertTriangle, color: 'text-red-400', value: 'Visível', sub }
    : { ...neutral, value: 'Não observado', sub };
}

/**
 * A janela de importação fica fora do conteúdo: quando os dados chegam, o conteúdo
 * troca de tela vazia para painel, e a janela precisa continuar aberta com a confirmação.
 */
export function HydricDashboard(props: HydricDashboardProps) {
  const [importUnitId, setImportUnitId] = useState<string | null>(null);
  return (
    <>
      <HydricContent {...props} onImport={setImportUnitId} />
      {importUnitId && <ImportData units={props.units} initialUnitId={importUnitId} onClose={() => setImportUnitId(null)} />}
    </>
  );
}

function HydricContent({ units, refreshKey, onImport }: HydricDashboardProps & { onImport: (unitId: string) => void }) {
  const [pickedUnit, setSelectedUnit] = useState<UnitIntelligence | undefined>(units[0]);
  // Sempre a versão mais recente da unidade (os dados chegam em tempo real do Firestore).
  const selectedUnit = units.find(u => u.id === pickedUnit?.id) ?? units[0];

  const unitId = selectedUnit?.id;
  const [leakState, setLeakState] = useState<LeakState | null>(null);
  useEffect(() => {
    if (!unitId) return;
    let current = true;
    setLeakState(null);
    fetchSurveysOfUnits([unitId])
      .then((s) => current && setLeakState({ unitId, result: leakFromSurveys(s), failed: false }))
      .catch((err) => {
        console.error('[Aquvaris] Vistorias da unidade:', err);
        if (current) setLeakState({ unitId, result: null, failed: true });
      });
    return () => { current = false; };
  }, [unitId, refreshKey]);

  if (!selectedUnit) {
    return (
      <EmptyState
        title="Ainda não há dados de consumo hídrico"
        text="Cadastre uma unidade em Empresas e depois importe a planilha de consumo de água dela."
      />
    );
  }

  if (selectedUnit.consumptionHistory.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-md text-center space-y-4">
          <p className="text-base font-semibold text-white">{selectedUnit.name} ainda não tem dados de consumo</p>
          <p className="text-sm text-slate-400">Importe a planilha que a empresa já usa (.xlsx ou .csv), com uma coluna de data e uma de consumo. Cada número fica ligado à linha do arquivo de origem.</p>
          {units.length > 1 && (
            <select className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm" value={selectedUnit.id} onChange={e => setSelectedUnit(units.find(u => u.id === e.target.value))}>
              {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          <button onClick={() => onImport(selectedUnit.id)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 font-semibold text-[#04140D] hover:bg-emerald-400">
            <FileSpreadsheet size={18} aria-hidden="true" /> Importar planilha
          </button>
        </div>
      </div>
    );
  }

  const target = compareWithTarget(selectedUnit.consumptionHistory);
  const hasExpected = target !== null;
  const partial = target && !target.complete ? `${target.records} de ${selectedUnit.consumptionHistory.length} registros com meta` : null;
  const deviation = target?.deviation ?? null;
  const lastSource = selectedUnit.dataSources?.filter(s => s.kind === 'agua').slice(-1)[0];

  const totalConsumption = selectedUnit.consumptionHistory.reduce((acc, d) => acc + d.value, 0);
  const leak = leakCard(leakState?.unitId === unitId ? leakState : null);

  const comparisonData = units.map(u => {
    const t = compareWithTarget(u.consumptionHistory);
    return {
      name: u.name.split(' ').slice(0, 2).join(' '),
      consumo: Math.round(u.consumptionHistory.reduce((acc, d) => acc + d.value, 0)),
      // Barra de meta só quando todos os registros têm meta; senão a comparação engana.
      meta: t?.complete ? Math.round(t.target) : undefined,
    };
  });

  return (
    <div className="flex-1 overflow-auto p-8 space-y-8 scrollbar-hide">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Consumo Hídrico</h1>
          <p className="text-sm text-slate-400">Consumo de água por unidade, a partir dos arquivos importados</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => onImport(selectedUnit.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-400 hover:bg-emerald-500/20">
            <FileSpreadsheet size={14} aria-hidden="true" /> Importar planilha
          </button>
          {units.map((u) => (
            <button
              key={u.id}
              onClick={() => setSelectedUnit(u)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest border transition-all',
                selectedUnit.id === u.id
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-white/5 border-white/5 text-slate-500 hover:text-white'
              )}
            >
              {u.name.split(' ')[0]}
            </button>
          ))}
        </div>
      </header>

      {/* KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Consumo Total',
            value: fmt(totalConsumption),
            unit: ' m³',
            icon: Activity,
            color: 'text-blue-400',
            sub: lastSource?.period ?? 'período importado',
          },
          {
            label: 'Meta',
            value: target ? fmt(target.target) : '—',
            unit: target ? ' m³' : '',
            icon: Target,
            color: target ? 'text-slate-200' : 'text-slate-400',
            sub: partial ?? (target ? 'Informada na planilha' : 'Sem meta informada'),
          },
          {
            label: 'Desvio da Meta',
            value: deviation === null ? '—' : `${deviation > 0 ? '+' : ''}${deviation.toLocaleString('pt-BR')}`,
            unit: deviation === null ? '' : '%',
            icon: deviation !== null && deviation > 0 ? TrendingUp : TrendingDown,
            color: deviation === null ? 'text-slate-400' : deviation > 0 ? 'text-red-400' : 'text-emerald-400',
            sub: deviation === null ? 'Sem meta informada'
              : `${deviation > 0 ? 'Acima da meta' : deviation < 0 ? 'Abaixo da meta' : 'Na meta'}${partial ? ', só nos registros com meta' : ''}`,
          },
          { label: 'Vazamento em Vistoria', unit: '', ...leak },
        ].map((kpi, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <GlassCard className="flex items-center gap-4">
              <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center bg-white/5 border border-white/10 shrink-0', kpi.color)}>
                <kpi.icon size={22} />
              </div>
              <div>
                <p className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">{kpi.label}</p>
                <p className={cn('text-2xl font-bold font-mono mt-0.5', kpi.color)}>
                  {kpi.value}<span className="text-sm text-slate-500">{kpi.unit}</span>
                </p>
                <p className="text-[10px] text-slate-600 font-mono">{kpi.sub}</p>
              </div>
            </GlassCard>
          </motion.div>
        ))}
      </section>

      {/* Gráfico de consumo */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <GlassCard className={cn('space-y-4', selectedUnit.alerts.length > 0 ? 'xl:col-span-2' : 'xl:col-span-3')}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-widest">Série Temporal — {selectedUnit.name}</h2>
            <div className="flex items-center gap-4 text-[10px] font-mono text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-blue-400 inline-block" /> Consumo Real</span>
              {hasExpected && <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-emerald-400 inline-block border-dashed border-t" /> Meta</span>}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={selectedUnit.consumptionHistory}>
              <defs>
                <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorExpected" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="timestamp" tick={{ fill: '#64748B', fontSize: 10 }} />
              <YAxis tick={{ fill: '#64748B', fontSize: 10 }} />
              <Tooltip
                contentStyle={{ background: '#0F172A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }}
                labelStyle={{ color: '#94A3B8', fontSize: 10 }}
              />
              <Area type="monotone" dataKey="value" stroke="#3B82F6" fill="url(#colorValue)" strokeWidth={2} name="Consumo Real" />
              {hasExpected && <Area type="monotone" dataKey="expected" stroke="#10B981" fill="url(#colorExpected)" strokeWidth={2} strokeDasharray="4 4" name="Meta" />}
            </AreaChart>
          </ResponsiveContainer>
          {lastSource && (
            <p className="text-[10px] font-mono text-slate-500">
              Fonte: {lastSource.fileName} · colunas "{lastSource.dateColumn}" e "{lastSource.valueColumn}" ({lastSource.originalUnit}, convertido para m³) · {lastSource.rowsUsed} linhas usadas, {lastSource.rowsSkipped} descartadas · importado em {new Date(lastSource.importedAt).toLocaleDateString('pt-BR')}
            </p>
          )}
        </GlassCard>

        {/* Só aparece quando há alerta: a ausência dele não prova que está tudo bem. */}
        {selectedUnit.alerts.length > 0 && (
          <GlassCard className="space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-widest">Alertas</h2>
            <div className="space-y-3">
              {selectedUnit.alerts.map((alert, i) => (
                <div key={i} className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl">
                  <p className="text-xs text-slate-300">{alert.message}</p>
                  <p className="text-[9px] font-mono text-slate-500 mt-1">{new Date(alert.timestamp).toLocaleString('pt-BR')}</p>
                </div>
              ))}
            </div>
          </GlassCard>
        )}
      </section>

      {/* Comparativo entre unidades */}
      <GlassCard className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-widest">Comparativo entre Unidades</h2>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={comparisonData} barGap={8}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 10 }} />
            <YAxis tick={{ fill: '#64748B', fontSize: 10 }} />
            <Tooltip
              contentStyle={{ background: '#0F172A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }}
            />
            <Bar dataKey="consumo" fill="#3B82F6" name="Consumo Real" radius={[4, 4, 0, 0]} />
            {comparisonData.some(d => d.meta !== undefined) && <Bar dataKey="meta" fill="#10B981" name="Meta" radius={[4, 4, 0, 0]} opacity={0.5} />}
          </BarChart>
        </ResponsiveContainer>
      </GlassCard>
    </div>
  );
}
