import { AlertTriangle, BrainCircuit } from 'lucide-react';
import { GlassCard } from './ui/GlassCard';
import type { DiagnosticResult } from '../services/geminiService';

/** Cada estado diz exatamente o que aconteceu. Nenhum texto de exemplo aparece como resultado. */
export type DiagnosisState =
  | { status: 'idle' }
  | { status: 'loading'; unitName: string }
  | { status: 'no-data'; unitName: string }
  | { status: 'error'; unitName: string }
  | { status: 'done'; unitName: string; basis: string[]; at: string; result: DiagnosticResult };

interface AIDiagnosisProps {
  state: DiagnosisState;
  hasUnits: boolean;
  onExecute: () => void;
}

function Items({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold text-white mb-1.5">{title}</h3>
      <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-slate-300">
        {items.map((t, i) => <li key={i}>{t}</li>)}
      </ul>
    </div>
  );
}

export function AIDiagnosis({ state, hasUnits, onExecute }: AIDiagnosisProps) {
  return (
    <GlassCard className="h-full flex flex-col">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20 shrink-0">
            <BrainCircuit className="text-emerald-400" size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Resumo com IA</h2>
            <p className="text-xs text-slate-400">{state.status === 'idle' ? 'Usa só os dados cadastrados da unidade' : state.unitName}</p>
          </div>
        </div>
        <button
          onClick={onExecute}
          disabled={!hasUnits || state.status === 'loading'}
          className="rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 transition-colors disabled:opacity-40"
        >
          {state.status === 'loading' ? 'Analisando…' : state.status === 'idle' ? 'Gerar resumo' : 'Gerar de novo'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto pr-2 scrollbar-hide text-sm text-slate-300" aria-live="polite">
        {state.status === 'idle' && (
          <p>{hasUnits ? 'Nenhum resumo gerado ainda.' : 'Cadastre uma unidade para gerar um resumo.'}</p>
        )}
        {state.status === 'loading' && <p>Lendo os dados da unidade…</p>}
        {state.status === 'no-data' && (
          <p>Ainda não há o que analisar. Faça uma vistoria ou importe uma planilha de água ou de resíduos desta unidade.</p>
        )}
        {state.status === 'error' && (
          <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-100">
            <AlertTriangle size={18} className="shrink-0 text-amber-400" aria-hidden="true" />
            <p><strong>A análise não foi feita.</strong> A IA não respondeu agora. Tente de novo em alguns minutos; seus dados continuam salvos.</p>
          </div>
        )}
        {state.status === 'done' && (
          <div className="space-y-4">
            <p className="leading-relaxed text-white">{state.result.summary}</p>
            <Items title="O que os dados mostram" items={state.result.findings} />
            <Items title="O que verificar" items={state.result.recommendations} />
            <Items title="Dados que faltam" items={state.result.missing} />
          </div>
        )}
      </div>

      {state.status === 'done' && (
        <p className="mt-5 pt-4 border-t border-white/5 text-xs text-slate-400">
          Texto gerado por IA em {state.at}, com base em: {state.basis.join(', ')}. Confira antes de decidir. Não é laudo técnico.
        </p>
      )}
    </GlassCard>
  );
}
