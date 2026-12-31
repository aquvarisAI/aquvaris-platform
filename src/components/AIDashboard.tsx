import React, { useEffect, useState } from 'react';
import { Sparkles, BrainCircuit, Loader2, ChevronRight, AlertTriangle, CheckCircle2, Activity, Droplets, Trash2, Shield } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GlassCard } from './ui/GlassCard';
import { AIText } from './ui/AIText';
import { UnitIntelligence, EnvironmentalRisk } from '../types';
import { cn } from '../lib/utils';
import { evaluationOf, NOT_EVALUATED, riskOf } from '../lib/evaluation';
import { fetchLatestSurvey } from '../lib/surveys';
import { describeBasis } from '../lib/unitSummary';
import { fetchAIUsage, type AIUsage } from '../lib/aiUsage';
import { aiFailureReason, analyzeUnit, type AnalysisPreset } from '../services/geminiService';

interface AIDashboardProps {
  units: UnitIntelligence[];
  onStartSurvey: (unit: UnitIntelligence) => void;
  /** Conta de uso da pessoa logada; null para a administradora, que não tem limite. */
  usageScope: string | null;
}

const PROMPTS: { id: AnalysisPreset; label: string; icon: typeof Droplets }[] = [
  { id: 'water',     label: 'Resumir consumo de água', icon: Droplets },
  { id: 'waste',     label: 'Resumir resíduos',        icon: Trash2 },
  { id: 'attention', label: 'Pontos para verificar',   icon: Shield },
  { id: 'missing',   label: 'Dados que faltam',        icon: Activity },
];

const RISK_COLOR: Record<EnvironmentalRisk, string> = {
  [EnvironmentalRisk.LOW]: 'text-emerald-400',
  [EnvironmentalRisk.MEDIUM]: 'text-amber-400',
  [EnvironmentalRisk.HIGH]: 'text-orange-400',
  [EnvironmentalRisk.CRITICAL]: 'text-red-400',
};

export function AIDashboard({ units, onStartSurvey, usageScope }: AIDashboardProps) {
  const [selectedUnit, setSelectedUnit] = useState<UnitIntelligence | null>(null);
  const [response, setResponse] = useState<string | null>(null);
  const [basis, setBasis] = useState<string[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [usage, setUsage] = useState<AIUsage | null>(null);

  // Relido depois de cada análise, para o saldo mostrado estar certo.
  useEffect(() => {
    if (!usageScope || loading) return;
    fetchAIUsage(usageScope).then(setUsage).catch((err) => console.error('[Aquvaris] Uso da IA:', err));
  }, [usageScope, loading]);
  const [noData, setNoData] = useState(false);
  const [activePrompt, setActivePrompt] = useState<AnalysisPreset | null>(null);

  const reset = () => { setResponse(null); setFailed(null); setNoData(false); };

  const ask = async (preset: AnalysisPreset) => {
    if (!selectedUnit) return;
    setLoading(true);
    reset();
    setActivePrompt(preset);
    try {
      const survey = await fetchLatestSurvey(selectedUnit.id);
      const used = describeBasis(selectedUnit, survey?.timestamp);
      setBasis(used);
      // Sem dado nenhum não há o que analisar: avisa sem gastar uma chamada à IA.
      if (used.length === 0) { setNoData(true); return; }
      setResponse(await analyzeUnit(selectedUnit, survey, preset));
    } catch (err) {
      console.error('[Aquvaris] Análise com IA falhou:', err);
      setFailed(aiFailureReason(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-auto p-8 space-y-8 scrollbar-hide">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Aquvaris AI</h1>
          <p className="text-sm text-slate-400">Análises dos dados cadastrados de cada unidade. As respostas são geradas por IA (Google Gemini) e precisam de conferência.</p>
        </div>
        {usage && (
          <p className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-300">
            <strong className="text-white">{usage.count}</strong> de {usage.limit} análises usadas neste mês
          </p>
        )}
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left — Seleção de unidade + prompts */}
        <div className="space-y-6">
          {/* Selecionar unidade */}
          <GlassCard className="space-y-4">
            <h3 className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Selecionar Unidade</h3>
            <div className="space-y-2">
              {units.map((unit) => (
                <button
                  key={unit.id}
                  disabled={loading}
                  onClick={() => { setSelectedUnit(unit); reset(); }}
                  className={cn(
                    'w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-left',
                    selectedUnit?.id === unit.id
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : 'bg-white/5 border-white/5 hover:border-white/20'
                  )}
                >
                  <div className={cn('w-2 h-2 rounded-full shrink-0', riskOf(unit) ? RISK_COLOR[riskOf(unit)!].replace('text-', 'bg-') : 'bg-slate-400')} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{unit.name}</p>
                    <p className={cn('text-[10px] font-mono', riskOf(unit) ? RISK_COLOR[riskOf(unit)!] : NOT_EVALUATED.color)}>{evaluationOf(unit) ? `${evaluationOf(unit)!.score}/100` : NOT_EVALUATED.label}</p>
                  </div>
                  {selectedUnit?.id === unit.id && <CheckCircle2 size={14} className="text-emerald-400 shrink-0 ml-auto" />}
                </button>
              ))}
            </div>
          </GlassCard>

          {/* Prompts rápidos */}
          <GlassCard className="space-y-3">
            <h3 className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Análises Rápidas</h3>
            {PROMPTS.map((p) => (
              <button
                key={p.id}
                onClick={() => ask(p.id)}
                disabled={!selectedUnit || loading}
                className={cn(
                  'w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-left',
                  activePrompt === p.id && response
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : 'bg-white/5 border-white/5 hover:border-emerald-500/20',
                  !selectedUnit || loading ? 'opacity-40 cursor-not-allowed' : ''
                )}
              >
                <p.icon size={14} className="text-emerald-400 shrink-0" />
                <span className="text-xs font-medium text-white">{p.label}</span>
                <ChevronRight size={12} className="text-slate-600 ml-auto shrink-0" />
              </button>
            ))}
          </GlassCard>
        </div>

        {/* Right — Chat / Resposta */}
        <div className="xl:col-span-2 space-y-4">
          {/* Resposta */}
          <AnimatePresence mode="wait">
            {loading && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center justify-center py-16 gap-4"
              >
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <BrainCircuit size={32} className="text-emerald-400 animate-pulse" />
                </div>
                <p className="text-xs font-mono text-slate-500 uppercase tracking-widest">Processando dados ambientais...</p>
              </motion.div>
            )}

            {failed && !loading && (
              <div key="failed" role="alert" className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                <AlertTriangle size={18} className="shrink-0 text-amber-400" aria-hidden="true" />
                <p><strong>A análise não foi feita.</strong> {failed}</p>
              </div>
            )}

            {noData && !loading && (
              <p key="no-data" role="status" className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-slate-300">
                Ainda não há o que analisar. Faça uma vistoria ou importe uma planilha de água ou de resíduos desta unidade.
              </p>
            )}

            {response && !loading && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <GlassCard className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                      <Sparkles size={16} className="text-emerald-400" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white">Aquvaris AI</p>
                      <p className="text-[10px] font-mono text-slate-500">{selectedUnit?.name}</p>
                    </div>
                  </div>
                  <div className="prose prose-invert prose-sm max-w-none">
                    <div className="text-sm text-slate-300 leading-relaxed">
                      <AIText text={response} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/5">
                    <p className="text-xs text-slate-400">
                      Gerado por IA. Base: {basis.join(', ')}. Não é laudo técnico.
                    </p>
                    <button
                      onClick={() => onStartSurvey(selectedUnit!)}
                      className="text-[10px] font-mono text-emerald-400 hover:underline uppercase tracking-widest"
                    >
                      Iniciar Nova Vistoria →
                    </button>
                  </div>
                </GlassCard>
              </motion.div>
            )}

            {!response && !failed && !noData && !loading && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center py-20 gap-4 text-slate-400"
              >
                <BrainCircuit size={48} aria-hidden="true" />
                <p className="text-xs font-mono uppercase tracking-widest">
                  {selectedUnit ? 'Escolha uma análise ao lado' : 'Selecione uma unidade para começar'}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
