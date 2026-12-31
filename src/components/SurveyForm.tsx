import React, { useState } from 'react';
import { 
  ClipboardCheck, 
  Droplets, 
  Users, 
  X,
  Zap,
  Trash2,
  Map as MapIcon,
  Activity,
  Sparkles,
  ShieldAlert,
  ChevronRight,
  Camera,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { TechnicalSurvey, UnitIntelligence, EnvironmentalRisk } from '../types';
import { db, auth } from '../lib/firebase';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { AIText } from './ui/AIText';
import { aiFailureReason, analyzeEvidenceImages, calculatePredictiveScore } from '../services/geminiService';
import { finalRisk } from '../lib/evaluation';
import { measure, missingAnswers, percent, type ScoredAnswers } from '../lib/surveyAnswers';

import { cn } from '../lib/utils';

interface SurveyFormProps {
  unit: UnitIntelligence;
  onClose: () => void;
  onSaved: () => void;
}

const STEPS = [
  { id: 1, label: 'Identificação', icon: Users, sub: 'Dados da empresa' },
  { id: 2, label: 'Território', icon: MapIcon, sub: 'Localização e entorno' },
  { id: 3, label: 'Água', icon: Droplets, sub: 'Consumo e captação' },
  { id: 4, label: 'Resíduos', icon: Trash2, sub: 'Geração e destinação' },
  { id: 5, label: 'Energia', icon: Zap, sub: 'Consumo e eficiência' },
  { id: 6, label: 'Risco Ambiental', icon: ShieldAlert, sub: 'Matriz de risco' },
  { id: 7, label: 'Evidências', icon: ClipboardCheck, sub: 'Anexos e registros' },
  { id: 8, label: 'Diagnóstico IA', icon: Sparkles, sub: 'Análise e recomendações' },
];

const RISK_LABEL: Record<EnvironmentalRisk, string> = { LOW: 'Baixo', MEDIUM: 'Médio', HIGH: 'Alto', CRITICAL: 'Crítico' };

/** Pergunta com opções. Nenhuma vem marcada: sem resposta é diferente de "não". */
function Choice<T extends string | boolean>({ label, value, options, onChange }: {
  label: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-slate-200">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`rounded-xl border px-5 py-3 text-sm font-semibold transition-colors ${
              value === o.value ? 'border-emerald-500 bg-emerald-500 text-[#04140D]' : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/40'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
const YES_NO = [{ value: true, label: 'Sim' }, { value: false, label: 'Não' }];

function PercentField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const invalid = value.trim() !== '' && percent(value) === null;
  return (
    <label className="block space-y-2">
      <span className="text-sm font-semibold text-slate-200">{label} (0 a 100%)</span>
      <span className="block text-xs text-slate-400">{hint}</span>
      <input
        type="number" min={0} max={100} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid}
        className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-2xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
      />
      {invalid && <span className="block text-xs text-amber-300">Use um número de 0 a 100.</span>}
    </label>
  );
}

export function SurveyForm({ unit, onClose, onSaved }: SurveyFormProps) {
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [images, setImages] = useState<string[]>([]);
  const [visionAnalysis, setVisionAnalysis] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [visionFailed, setVisionFailed] = useState<string | null>(null);

  const [saveFailed, setSaveFailed] = useState(false);

  // Tudo começa sem resposta: o que ninguém preencheu não pode contar como ideal.
  const [formData, setFormData] = useState<ScoredAnswers & {
    occupiedArea: string; meterReading: string; wasteKG: string; kwhReading: string; peakDemand: string;
    riskDetails: string; observations: string;
  }>({
    occupiedArea: '',
    landscapeIntegrity: '',
    meterReading: '',
    observedLeaks: null,
    waterPressure: null,
    wasteKG: '',
    segregationScore: '',
    hazardousWaste: null,
    kwhReading: '',
    peakDemand: '',
    mainGridStable: null,
    liability: null,
    riskCategory: null,
    riskDetails: '',
    observations: ''
  });

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImages(prev => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    }
  };

  const removeImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  };

  const buildSurvey = (): TechnicalSurvey => ({
    unitId: unit.id,
    inspectorId: auth.currentUser?.uid ?? '',
    timestamp: new Date().toISOString(),
    territorial: {
      occupiedArea: measure(formData.occupiedArea),
      landscapeIntegrity: percent(formData.landscapeIntegrity)
    },
    hydric: {
      meterReading: measure(formData.meterReading),
      observedLeaks: formData.observedLeaks,
      waterPressure: formData.waterPressure
    },
    waste: {
      volumeKG: measure(formData.wasteKG),
      segregationScore: percent(formData.segregationScore),
      hazardousWaste: formData.hazardousWaste
    },
    energy: {
      kwhReading: measure(formData.kwhReading),
      peakDemand: measure(formData.peakDemand),
      mainGridStable: formData.mainGridStable
    },
    risk: {
      environmentalLiability: formData.liability,
      riskCategory: formData.riskCategory,
      riskDetails: formData.riskDetails
    },
  });

  // A nota só existe quando todas as respostas que entram nela foram dadas.
  const missing = missingAnswers(formData);
  const score = missing.length === 0 ? calculatePredictiveScore(buildSurvey()).total : null;

  const handleSubmit = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setSaveFailed(false);

    const surveyData: TechnicalSurvey = {
      ...buildSurvey(),
      evidenceImages: images,
      calculatedScore: score,
      aiDiagnostic: visionAnalysis ?? '',
      observations: formData.observations
    };

    try {
      // Grava a vistoria e a nota da unidade juntas: ou as duas, ou nenhuma.
      const batch = writeBatch(db);
      batch.set(doc(collection(db, 'surveys')), surveyData);
      // Vistoria incompleta não muda a nota nem a cor da unidade.
      if (score !== null && formData.riskCategory) {
        batch.update(doc(db, 'units', unit.id), {
          currentScore: score,
          risk: finalRisk(score, formData.riskCategory),
          lastSurveyAt: surveyData.timestamp,
        });
      }
      await batch.commit();
      onSaved();
    } catch (error) {
      console.error("Error saving survey:", error);
      setSaveFailed(true);
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#080C14]/90 backdrop-blur-md">
      <motion.div 
        initial={{ opacity: 0, scale: 0.98, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-[#0B1118] w-full max-w-5xl h-[85vh] border border-white/10 rounded-2xl overflow-hidden flex shadow-2xl"
      >
        {/* Left Sidebar - Steps Protocol */}
        <div className="w-72 bg-[#0F172A]/50 border-r border-white/5 flex flex-col shrink-0 overflow-y-auto scrollbar-hide">
          <div className="p-8 border-b border-white/5">
            <h2 className="text-sm font-bold uppercase tracking-[0.2em] mb-1">Protocolo de Vistoria</h2>
            <p className="text-[10px] font-mono text-gray-500 uppercase tracking-widest whitespace-nowrap">Nova vistoria · {new Date().toLocaleDateString('pt-BR')}</p>
          </div>
          
          <div className="flex-1">
            {STEPS.map((s) => (
              <button
                key={s.id}
                disabled={loading}
                onClick={() => setStep(s.id)}
                className={`w-full flex items-center gap-4 px-8 py-5 border-l-2 transition-all group ${
                  step === s.id 
                    ? 'border-emerald-500 bg-emerald-500/5' 
                    : 'border-transparent text-gray-500 hover:text-white'
                }`}
              >
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-mono border ${
                  step === s.id ? 'bg-emerald-500 text-white border-emerald-500' : 'border-white/10'
                }`}>
                  {s.id}
                </div>
                <div className="text-left">
                  <p className={`text-xs font-bold uppercase tracking-widest ${step === s.id ? 'text-white' : 'text-gray-500'}`}>
                    {s.label}
                  </p>
                  <p className="text-[9px] text-gray-600 truncate mt-0.5">{s.sub}</p>
                </div>
              </button>
            ))}
          </div>
          
          <div className="p-8 border-t border-white/5 bg-[#080C14]/40">
             <div className="flex justify-between items-center text-[10px] font-mono text-gray-500 uppercase tracking-widest leading-none">
                <span>Progresso</span>
                <span>{Math.round((step/8)*100)}%</span>
             </div>
             <div className="h-1 bg-white/5 rounded-full mt-3 overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${(step/8)*100}%` }}
                  className="h-full bg-emerald-500" 
                />
             </div>
          </div>
        </div>

        {/* Right Content Area */}
        <div className="flex-1 flex flex-col min-w-0 bg-gradient-to-br from-[#0B1118] to-[#080C14]">
          {/* Header */}
          <div className="px-10 py-8 flex items-center justify-between border-b border-white/5 shrink-0">
             <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400">
                   {React.createElement(STEPS[step-1].icon, { size: 24 })}
                </div>
                <div>
                   <h3 className="text-lg font-bold tracking-tight uppercase leading-none">{STEPS[step-1].label}</h3>
                   <p className="text-[10px] font-mono text-gray-500 uppercase tracking-widest mt-1 opacity-60">Fase Operacional — Camada {step}</p>
                </div>
             </div>
             <button onClick={onClose} className="w-10 h-10 rounded-full hover:bg-white/5 flex items-center justify-center text-gray-500 hover:text-white transition-all">
                <X size={20} />
             </button>
          </div>

          {/* Form Scroll Area */}
          <div className="flex-1 overflow-y-auto px-10 py-10 scrollbar-hide">
             <AnimatePresence mode="wait">
               <motion.div
                 key={step}
                 initial={{ opacity: 0, x: 20 }}
                 animate={{ opacity: 1, x: 0 }}
                 exit={{ opacity: 0, x: -20 }}
                 className="max-w-xl"
               >
                 {step === 1 && (
                   <div className="space-y-8">
                      <div className="p-6 rounded-xl border border-white/5 bg-white/[0.02] flex items-center gap-6">
                         <div className="w-16 h-16 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400 border border-emerald-500/20">
                            <Activity size={32} />
                         </div>
                         <div>
                            <p className="text-xl font-bold uppercase tracking-tight leading-none">{unit.name}</p>
                            <p className="text-xs text-gray-500 mt-2 italic opacity-60">{unit.address}</p>
                         </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                         <div className="p-5 bg-white/5 rounded-xl border border-white/5">
                            <p className="stat-label">Analista Responsável</p>
                            <p className="text-sm font-semibold mt-1">{auth.currentUser?.displayName || 'Bruna'}</p>
                         </div>
                         <div className="p-5 bg-white/5 rounded-xl border border-white/5">
                            <p className="stat-label">Selo Temporal</p>
                            <p className="text-sm font-semibold mt-1">{new Date().toLocaleDateString('pt-BR')} — <span className="text-emerald-400">REALTIME</span></p>
                         </div>
                      </div>
                   </div>
                 )}

                 {step === 2 && (
                   <div className="space-y-8">
                      <div className="space-y-3">
                        <label className="stat-label">Área Ocupada (m²)</label>
                        <input 
                          type="number" 
                          className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-2xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                          value={formData.occupiedArea}
                          onChange={(e) => setFormData({...formData, occupiedArea: e.target.value})}
                        />
                      </div>
                      <PercentField label="Integridade da paisagem" hint="100% = área preservada; 0% = totalmente degradada." value={formData.landscapeIntegrity} onChange={(v) => setFormData({...formData, landscapeIntegrity: v})} />
                   </div>
                 )}

                 {step === 3 && (
                   <div className="space-y-8">
                      <div className="space-y-3">
                        <label className="stat-label">Leitura de Hidrômetro</label>
                        <div className="relative">
                          <input 
                            type="number" 
                            className="w-full bg-white/5 border border-white/10 rounded-xl p-6 text-4xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none placeholder:text-white/5" 
                            value={formData.meterReading} 
                            onChange={(e) => setFormData({...formData, meterReading: e.target.value})} 
                            placeholder="000000.0" 
                          />
                          <div className="absolute right-6 top-1/2 -translate-y-1/2 p-2 bg-white/5 rounded border border-white/10">
                             <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest leading-none">m³</span>
                          </div>
                        </div>
                      </div>
                      <Choice label="Há vazamento visível?" value={formData.observedLeaks} options={YES_NO} onChange={(v) => setFormData({...formData, observedLeaks: v})} />
                      <Choice label="Pressão da água" value={formData.waterPressure} options={[{ value: 'LOW', label: 'Baixa' }, { value: 'NORMAL', label: 'Normal' }, { value: 'HIGH', label: 'Alta' }]} onChange={(v) => setFormData({...formData, waterPressure: v})} />
                   </div>
                 )}

                 {step === 4 && (
                   <div className="space-y-8">
                      <div className="space-y-3">
                        <label className="stat-label">Geração de Resíduos (KG/dia)</label>
                        <input type="number" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-2xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none" value={formData.wasteKG} onChange={(e) => setFormData({...formData, wasteKG: e.target.value})} />
                      </div>
                      <PercentField label="Separação dos resíduos" hint="Quanto do resíduo é separado corretamente por tipo." value={formData.segregationScore} onChange={(v) => setFormData({...formData, segregationScore: v})} />
                      <Choice label="Há resíduos perigosos?" value={formData.hazardousWaste} options={YES_NO} onChange={(v) => setFormData({...formData, hazardousWaste: v})} />
                   </div>
                 )}

                 {step === 5 && (
                   <div className="space-y-8">
                       <div className="space-y-3">
                        <label className="stat-label">Medição Elétrica (kWh)</label>
                        <input type="number" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-2xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none" value={formData.kwhReading} onChange={(e) => setFormData({...formData, kwhReading: e.target.value})} />
                      </div>
                      <div className="space-y-2">
                        <label className="stat-label">Pico kW</label>
                        <input type="number" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-sm font-mono outline-none focus:ring-1 focus:ring-emerald-500" value={formData.peakDemand} onChange={(e) => setFormData({...formData, peakDemand: e.target.value})} />
                      </div>
                      <Choice label="A rede elétrica é estável?" value={formData.mainGridStable} options={YES_NO} onChange={(v) => setFormData({...formData, mainGridStable: v})} />
                   </div>
                 )}

                 {step === 6 && (
                   <div className="space-y-8">
                      <Choice label="Nível de risco observado" value={formData.riskCategory} options={Object.values(EnvironmentalRisk).map((v) => ({ value: v, label: RISK_LABEL[v] }))} onChange={(v) => setFormData({...formData, riskCategory: v})} />
                      <Choice label="Há inconformidade legal ou passivo ambiental?" value={formData.liability} options={YES_NO} onChange={(v) => setFormData({...formData, liability: v})} />
                      <textarea 
                        placeholder="Descrever matriz de risco identificada..."
                        className="w-full bg-white/5 border border-white/10 rounded-xl p-6 text-sm font-sans focus:ring-2 focus:ring-emerald-500 outline-none h-40 resize-none"
                        value={formData.riskDetails}
                        onChange={(e) => setFormData({...formData, riskDetails: e.target.value})}
                      />
                   </div>
                 )}

                 {step === 7 && (
                   <div className="space-y-8">
                      <div className="flex items-center justify-between p-6 bg-white/2 rounded-2xl border border-white/5">
                         <p className="text-xs text-gray-400 italic">Camada de evidências óticas para validação por IA e Auditoria.</p>
                         <label className="flex items-center gap-3 bg-emerald-500 hover:bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest cursor-pointer transition-all shadow-lg shadow-emerald-500/20 active:scale-95">
                            <Camera size={16} />
                            Capturar Imagem
                            <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                         </label>
                      </div>

                      <div className="grid grid-cols-3 gap-4">
                         {images.map((img, i) => (
                           <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} key={i} className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-white/10">
                              <img src={img} className="w-full h-full object-cover" />
                              <button 
                                onClick={() => removeImage(i)}
                                className="absolute top-2 right-2 w-8 h-8 rounded-full bg-rose-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                              >
                                <X size={14} />
                              </button>
                           </motion.div>
                         ))}
                         {images.length === 0 && (
                            <div className="col-span-3 h-40 border-2 border-dashed border-white/5 rounded-2xl flex flex-col items-center justify-center gap-3 grayscale opacity-30">
                               <Camera size={32} />
                               <span className="stat-label">Aguardando Captura</span>
                            </div>
                         )}
                      </div>

                      <div className="space-y-3">
                         <label className="stat-label">Relato de Campo Técnico</label>
                         <textarea 
                            className="w-full bg-white/5 border border-white/10 rounded-xl p-6 text-sm font-sans focus:ring-2 focus:ring-emerald-500 outline-none h-40 resize-none"
                            placeholder="Descreva as condições observadas durante o protocolo..."
                            value={formData.observations}
                            onChange={(e) => setFormData({...formData, observations: e.target.value})}
                         />
                      </div>
                   </div>
                 )}

                 {step === 8 && (
                   <div className="space-y-8 flex flex-col items-center justify-center">
                       <div className="w-full bg-gradient-to-br from-emerald-500/20 to-[#080C14] border border-emerald-500/20 p-10 rounded-2xl text-center relative overflow-hidden group">
                          <div className="absolute top-0 right-0 p-8 text-emerald-500/10 group-hover:scale-110 transition-transform duration-1000">
                             <Sparkles size={120} />
                          </div>
                          <p className="text-[10px] font-mono text-emerald-400 uppercase tracking-[0.2em] mb-4">Pontuação da vistoria</p>
                          {score !== null ? (
                            <div className="text-7xl font-bold bg-gradient-to-t from-emerald-500 to-white bg-clip-text text-transparent">{score}</div>
                          ) : (
                            <div className="relative space-y-4 text-left">
                              <p className="text-base font-semibold text-white">Sem nota: faltam {missing.length} {missing.length === 1 ? 'resposta' : 'respostas'}.</p>
                              <ul className="space-y-2">
                                {missing.map((m) => (
                                  <li key={m.label}>
                                    <button type="button" onClick={() => setStep(m.step)} className="text-sm text-emerald-300 underline underline-offset-4 hover:text-white">
                                      {STEPS[m.step - 1].label}: {m.label}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                              <p className="text-xs text-slate-300">Você pode salvar assim, mas a nota e a cor da unidade não mudam. Depois de salva, a vistoria não pode ser editada.</p>
                            </div>
                          )}
                       </div>

                       <div className="w-full bg-white/2 border border-white/5 rounded-2xl p-8 space-y-6">
                           <div className="flex items-center justify-between">
                              <h4 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Image Vision Engine</h4>
                              <button 
                                onClick={async () => {
                                  setIsAnalyzing(true);
                                  const context = `Vistoria de ${unit.name} - Risco: ${formData.riskCategory ? RISK_LABEL[formData.riskCategory] : 'não informado'}. Vazamento: ${formData.observedLeaks === null ? 'não informado' : formData.observedLeaks ? 'Sim' : 'Não'}. ${formData.observations}`;
                                  setVisionFailed(null);
                                  try {
                                    setVisionAnalysis(await analyzeEvidenceImages(images, context));
                                  } catch (err) {
                                    console.error('[Aquvaris] Análise das fotos falhou:', err);
                                    setVisionAnalysis(null);
                                    setVisionFailed(aiFailureReason(err));
                                  } finally {
                                    setIsAnalyzing(false);
                                  }
                                }}
                                disabled={isAnalyzing || images.length === 0}
                                className="px-4 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[9px] font-bold uppercase tracking-widest hover:bg-emerald-500 hover:text-white transition-all disabled:opacity-50"
                              >
                                {isAnalyzing ? 'Processando...' : visionAnalysis ? 'Mapear Novamente' : 'Iniciar Escaneamento'}
                              </button>
                           </div>

                           <div className="min-h-[140px] flex items-center justify-center">
                              {visionFailed ? (
                                <p role="alert" className="text-sm text-amber-200 text-center px-6"><strong>As fotos não foram analisadas.</strong> {visionFailed} Você pode salvar a vistoria assim mesmo.</p>
                              ) : visionAnalysis ? (
                                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs text-emerald-100/70 leading-loose italic text-center px-6">
                                   <AIText text={visionAnalysis} />
                                </motion.div>
                              ) : (
                                <div className="flex flex-col items-center gap-4 opacity-20 grayscale">
                                   <BrainCircuit className="text-white" size={40} />
                                   <span className="text-[10px] uppercase font-mono tracking-widest">{images.length === 0 ? 'Adicione fotos na etapa Evidências' : 'Fotos prontas para análise'}</span>
                                </div>
                              )}
                           </div>
                       </div>
                   </div>
                 )}
               </motion.div>
             </AnimatePresence>
          </div>

          {/* Footer Controls */}
          <div className="px-10 py-8 border-t border-white/5 bg-[#080C14]/60 flex items-center justify-between shrink-0">
             {step > 1 ? (
                <button 
                  onClick={() => setStep(s => s - 1)}
                  className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest text-gray-500 hover:text-white transition-colors"
                >
                  Fase Anterior
                </button>
             ) : <div />}

             <div className="flex items-center gap-4">
                {saveFailed && <p role="alert" className="max-w-[260px] text-xs text-amber-200">A vistoria não foi salva. Confira a internet e tente de novo; suas respostas continuam aqui.</p>}
                {step < 8 ? (
                   <button 
                     onClick={() => {
                       setStep(s => s + 1);
                     }}
                     className="group flex items-center gap-3 bg-white/5 hover:bg-emerald-500 hover:text-white border border-white/10 hover:border-emerald-500 px-8 py-3.5 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all active:scale-95 shadow-xl shadow-black/20"
                   >
                     Próxima Fase
                     <ChevronRight size={16} className="text-emerald-500 group-hover:text-white transition-colors" />
                   </button>
                ) : (
                   <button 
                     onClick={handleSubmit}
                     disabled={loading}
                     className="flex items-center gap-3 bg-emerald-500 text-white px-10 py-4 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-emerald-600 transition-all shadow-xl shadow-emerald-500/20 active:scale-95 disabled:opacity-50"
                   >
                     {loading ? 'Salvando…' : score === null ? 'Salvar sem nota' : 'Salvar vistoria'}
                     <CheckCircle2 size={18} />
                   </button>
                )}
             </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function BrainCircuit({ className, size }: { className?: string, size?: number }) {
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
      <path d="M12 4.5V2" />
      <path d="M18 7.5 19.4 6" />
      <path d="M22 12h-2.5" />
      <path d="M18 16.5 19.4 18" />
      <path d="M12 19.5V22" />
      <path d="M6 16.5 4.6 18" />
      <path d="M2 12h2.5" />
      <path d="M6 7.5 4.6 6" />
      <path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
    <circle cx="12" cy="12" r="2" />
    </svg>
   )
}
