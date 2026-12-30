import React, { useEffect, useState } from 'react';
import { 
  Search as SearchIcon,
  Filter as FilterIcon,
  Plus, 
  ChevronRight, 
  Activity, 
  Clock, 
  X,
  MapPin,
  CheckCircle2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GlassCard } from './ui/GlassCard';
import { UnitIntelligence, EnvironmentalRisk, TechnicalSurvey } from '../types';
import { cn } from '../lib/utils';
import { NOT_EVALUATED, riskOf } from '../lib/evaluation';
import { fetchSurveysOfUnits } from '../lib/surveys';

interface SurveyDashboardProps {
  units: UnitIntelligence[];
  onStartSurvey: (unit: UnitIntelligence) => void;
  /** Muda quando uma vistoria é aberta ou fechada, para a lista ser lida de novo. */
  refreshKey?: boolean;
}

const RISK_BADGE: Record<EnvironmentalRisk, { label: string; style: string }> = {
  LOW: { label: 'Baixo risco', style: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' },
  MEDIUM: { label: 'Risco médio', style: 'bg-amber-500/10 text-amber-500 border-amber-500/20' },
  HIGH: { label: 'Alto risco', style: 'bg-orange-500/10 text-orange-500 border-orange-500/20' },
  CRITICAL: { label: 'Crítico', style: 'bg-red-500/10 text-red-500 border-red-500/20' },
};
const riskBadge = (unit: UnitIntelligence) => {
  const risk = riskOf(unit);
  return risk ? RISK_BADGE[risk] : { label: NOT_EVALUATED.label, style: cn(NOT_EVALUATED.bg, NOT_EVALUATED.color, NOT_EVALUATED.border) };
};

type FilterType = 'all' | 'completed' | 'incomplete';

/** Vistoria incompleta é a que foi salva sem nota. */
const statusOf = (s: TechnicalSurvey) => (typeof s.calculatedScore === 'number' ? 'completed' : 'incomplete');

const STATUS: Record<'completed' | 'incomplete', { label: string; style: string }> = {
  completed: { label: 'Completa', style: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' },
  incomplete: { label: 'Incompleta', style: 'bg-amber-500/10 border-amber-500/20 text-amber-400' },
};

export function SurveyDashboard({ units, onStartSurvey, refreshKey }: SurveyDashboardProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);

  const filteredUnits = units.filter(u => 
    u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.address.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const [surveys, setSurveys] = useState<TechnicalSurvey[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const unitIds = units.map((u) => u.id).join('|');

  useEffect(() => {
    let current = true;
    fetchSurveysOfUnits(unitIds ? unitIds.split('|') : [])
      .then((found) => { if (current) { setSurveys(found); setLoadState('ready'); } })
      .catch((err) => { console.error('[Aquvaris] Histórico de vistorias:', err); if (current) setLoadState('error'); });
    return () => { current = false; };
  }, [unitIds, refreshKey]);

  const unitName = (id: string) => units.find((u) => u.id === id)?.name ?? 'Unidade';
  const filteredInspections = surveys.filter((s) =>
    (filter === 'all' || statusOf(s) === filter) && unitName(s.unitId).toLowerCase().includes(searchTerm.toLowerCase()));
  const completedCount = surveys.filter((s) => statusOf(s) === 'completed').length;
  const incompleteCount = surveys.length - completedCount;

  const handleSelectUnit = (unit: UnitIntelligence) => {
    setIsUnitModalOpen(false);
    onStartSurvey(unit);
  };

  return (
    <>
      <div className="flex-1 overflow-auto p-8 space-y-8 scrollbar-hide">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Vistoria Inteligente</h1>
            <p className="text-sm text-slate-400">
              Vistorias das unidades cadastradas
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative group">
              <SearchIcon size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:text-emerald-400 transition-colors" />
              <input 
                type="text" 
                placeholder="Pesquisar território..."
                className="pl-12 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm focus:ring-1 focus:ring-emerald-500/50 outline-none w-64 transition-all placeholder:text-gray-600"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button className="p-2.5 bg-white/5 border border-white/10 rounded-xl text-slate-400 hover:text-white transition-all">
              <FilterIcon size={18} />
            </button>
          </div>
        </header>

        {/* Status Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Novo Protocolo */}
          <GlassCard 
            onClick={() => setIsUnitModalOpen(true)}
            className="flex items-center gap-6 group hover:border-emerald-500/30 transition-all cursor-pointer"
          >
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-400 border border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.1)] group-hover:bg-emerald-500 group-hover:text-white transition-all">
              <Plus size={28} />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-widest text-white">Novo Protocolo</h3>
              <p className="text-[10px] text-slate-500 font-mono mt-1">INICIAR COLETA EM CAMPO</p>
            </div>
          </GlassCard>

          {/* Completas */}
          <GlassCard 
            onClick={() => setFilter(filter === 'completed' ? 'all' : 'completed')}
            className={cn(
              "flex items-center gap-6 relative overflow-hidden cursor-pointer transition-all",
              filter === 'completed' ? 'border-blue-500/40 bg-blue-500/5' : 'hover:border-blue-500/20'
            )}
          >
            <div className={cn(
              "w-14 h-14 rounded-2xl flex items-center justify-center border transition-all",
              filter === 'completed' 
                ? 'bg-blue-500 text-white border-blue-500' 
                : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
            )}>
              <Activity size={28} />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-widest text-white">Completas</h3>
              <p className="text-[10px] text-slate-500 font-mono mt-1">VISTORIAS COM NOTA</p>
              {filter === 'completed' && (
                <p className="text-[9px] text-blue-400 font-mono mt-1">● FILTRO ATIVO</p>
              )}
            </div>
            <p className="text-7xl absolute -right-4 -bottom-4 opacity-5 font-bold">{completedCount}</p>
          </GlassCard>

          {/* Incompletas */}
          <GlassCard 
            onClick={() => setFilter(filter === 'incomplete' ? 'all' : 'incomplete')}
            className={cn(
              "flex items-center gap-6 relative overflow-hidden cursor-pointer transition-all",
              filter === 'incomplete' ? 'border-amber-500/40 bg-amber-500/5' : 'hover:border-amber-500/20'
            )}
          >
            <div className={cn(
              "w-14 h-14 rounded-2xl flex items-center justify-center border transition-all",
              filter === 'incomplete' 
                ? 'bg-amber-500 text-white border-amber-500' 
                : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
            )}>
              <Clock size={28} />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-widest text-white">Incompletas</h3>
              <p className="text-[10px] text-slate-500 font-mono mt-1">SALVAS SEM NOTA</p>
              {filter === 'incomplete' && (
                <p className="text-[9px] text-amber-400 font-mono mt-1">● FILTRO ATIVO</p>
              )}
            </div>
            <p className="text-7xl absolute -right-4 -bottom-4 opacity-5 font-bold">{incompleteCount}</p>
          </GlassCard>
        </section>

        {/* Unidades */}
        <section className="space-y-4">
          <div className="flex items-center justify-between px-2">
            <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-500">Unidades Disponíveis para Auditório</h2>
            <span className="text-[10px] font-mono text-emerald-400">{filteredUnits.length} UNIDADES MAPEADAS</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredUnits.map((unit) => (
              <GlassCard 
                key={unit.id}
                className="group hover:border-emerald-500/30 transition-all flex flex-col justify-between h-48"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div className="p-2.5 bg-white/5 rounded-xl border border-white/10 group-hover:bg-emerald-500/10 group-hover:border-emerald-500/20 transition-all">
                      <Building2Icon size={20} className="text-slate-400 group-hover:text-emerald-400" />
                    </div>
                    <div className={cn(
                      "px-2 py-0.5 rounded-[4px] text-[8px] font-mono uppercase tracking-widest border",
                      riskBadge(unit).style
                    )}>
                      {riskBadge(unit).label}
                    </div>
                  </div>
                  
                  <div className="mt-4">
                    <h3 className="font-bold text-sm text-white group-hover:text-emerald-400 transition-colors uppercase truncate">{unit.name}</h3>
                    <p className="text-[10px] text-slate-500 font-mono mt-1 truncate">{unit.address}</p>
                  </div>
                </div>

                <button 
                  onClick={() => onStartSurvey(unit)}
                  className="w-full mt-4 flex items-center justify-center gap-2 bg-white/5 hover:bg-emerald-500 text-[10px] font-bold uppercase tracking-widest py-3 rounded-xl transition-all border border-white/5 group-hover:border-emerald-500/20"
                >
                  Iniciar Protocolo
                  <ChevronRight size={14} />
                </button>
              </GlassCard>
            ))}
          </div>
        </section>

        {/* Histórico */}
        <section className="space-y-4 pb-10">
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center gap-4">
              <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-500">Histórico de vistorias</h2>
              {filter !== 'all' && (
                <span className={cn(
                  "text-[9px] font-mono px-2 py-0.5 rounded border uppercase tracking-widest",
                  filter === 'completed' ? 'text-blue-400 border-blue-500/20 bg-blue-500/10' : 'text-amber-400 border-amber-500/20 bg-amber-500/10'
                )}>
                  {filter === 'completed' ? 'Completas' : 'Incompletas'} — {filteredInspections.length} resultado{filteredInspections.length !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            {filter !== 'all' && (
              <button onClick={() => setFilter('all')} className="text-[10px] font-mono text-emerald-400 hover:underline">LIMPAR FILTRO</button>
            )}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={filter}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-2"
            >
              {filteredInspections.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-600 gap-3">
                  <CheckCircle2 size={32} />
                  <p className="text-xs font-mono uppercase tracking-widest">{loadState === 'loading' ? 'Carregando vistorias…' : loadState === 'error' ? 'Não foi possível carregar as vistorias. Recarregue a página.' : 'Nenhuma vistoria encontrada'}</p>
                </div>
              ) : (
                filteredInspections.map((survey, i) => (
                  <motion.div
                    key={survey.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="flex items-center justify-between p-4 bg-white/[0.02] border border-white/5 rounded-xl hover:bg-white/5 transition-all group"
                  >
                    <div className="flex items-center gap-6">
                      <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-slate-500 group-hover:text-emerald-400 font-mono text-[10px]">
                        {i + 1}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white uppercase tracking-tight">{unitName(survey.unitId)}</p>
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5">{new Date(survey.timestamp).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-10">
                      <div className="text-right">
                        <p className="text-[9px] font-mono text-slate-500 uppercase tracking-widest">Nota</p>
                        <p className="text-sm font-bold text-emerald-400">{survey.calculatedScore ?? '—'}</p>
                      </div>
                      <div className={cn(
                        "px-3 py-1 rounded-md text-[9px] font-bold uppercase tracking-widest border",
                        STATUS[statusOf(survey)].style
                      )}>
                        {STATUS[statusOf(survey)].label}
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>

      {/* Modal: Selecionar Unidade */}
      <AnimatePresence>
        {isUnitModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#080C14]/90 backdrop-blur-md"
            onClick={() => setIsUnitModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#0B1118] w-full max-w-lg border border-white/10 rounded-2xl overflow-hidden shadow-2xl"
            >
              {/* Modal Header */}
              <div className="px-8 py-6 border-b border-white/5 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-[0.2em]">Selecionar Unidade</h2>
                  <p className="text-[10px] font-mono text-slate-500 mt-1">ESCOLHA O TERRITÓRIO PARA AUDITORIA</p>
                </div>
                <button
                  onClick={() => setIsUnitModalOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-white/5 flex items-center justify-center text-slate-500 hover:text-white transition-all"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-3 max-h-[60vh] overflow-y-auto scrollbar-hide">
                {units.map((unit) => (
                  <motion.button
                    key={unit.id}
                    whileHover={{ x: 4 }}
                    onClick={() => handleSelectUnit(unit)}
                    className="w-full flex items-center gap-5 p-5 bg-white/[0.02] hover:bg-emerald-500/5 border border-white/5 hover:border-emerald-500/30 rounded-xl transition-all group text-left"
                  >
                    <div className="w-12 h-12 rounded-xl bg-white/5 group-hover:bg-emerald-500/10 border border-white/10 group-hover:border-emerald-500/20 flex items-center justify-center transition-all">
                      <Building2Icon size={20} className="text-slate-400 group-hover:text-emerald-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold uppercase tracking-tight text-white group-hover:text-emerald-400 transition-colors truncate">{unit.name}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <MapPin size={10} className="text-slate-600 shrink-0" />
                        <p className="text-[10px] text-slate-500 font-mono truncate">{unit.address}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className={cn(
                        "px-2 py-0.5 rounded text-[8px] font-mono uppercase tracking-widest border",
                        riskBadge(unit).style
                      )}>
                        {riskBadge(unit).label}
                      </div>
                      <ChevronRight size={14} className="text-slate-600 group-hover:text-emerald-400 transition-colors" />
                    </div>
                  </motion.button>
                ))}
              </div>

              {/* Modal Footer */}
              <div className="px-8 py-4 border-t border-white/5 bg-[#080C14]/40">
                <p className="text-[10px] font-mono text-slate-600 text-center uppercase tracking-widest">
                  {units.length} unidade{units.length !== 1 ? 's' : ''} disponível{units.length !== 1 ? 'eis' : ''} para auditoria
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Building2Icon({ size, className }: { size?: number, className?: string }) {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      width={size || 24} 
      height={size || 24} 
      viewBox="0 0 24 24" 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      className={className}
    >
      <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
      <path d="M9 22v-4h6v4" />
      <path d="M8 6h.01" />
      <path d="M16 6h.01" />
      <path d="M8 10h.01" />
      <path d="M16 10h.01" />
      <path d="M8 14h.01" />
      <path d="M16 14h.01" />
      <path d="M12 6h.01" />
      <path d="M12 10h.01" />
      <path d="M12 14h.01" />
    </svg>
  );
}