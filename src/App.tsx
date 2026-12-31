import React, { useState, useEffect, useMemo } from 'react';
import { Settings, Search, LogIn, LogOut } from 'lucide-react';
import { UnitIntelligence, EnvironmentalRisk, AlertType, TechnicalSurvey } from './types';
import { aiFailureReason, generateEnvironmentalDiagnostic } from './services/geminiService';
import { fetchLatestSurvey } from './lib/surveys';
import { describeBasis } from './lib/unitSummary';
import { aiScope } from './lib/aiUsage';
import { averageScore, countRisk } from './lib/evaluation';
import { auth, loginWithGoogle, logout, db, testFirestoreConnection } from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { Sidebar } from './components/Sidebar';
import { Landing } from './components/Landing';
import { SurveyForm } from './components/SurveyForm';
import { AddUnitForm } from './components/AddUnitForm';
import { MetricCard } from './components/MetricCard';
import { EnvironmentalMap } from './components/EnvironmentalMap';
import { AIDiagnosis, type DiagnosisState } from './components/AIDiagnosis';
import { GlassCard } from './components/ui/GlassCard';
import { SurveyDashboard } from './components/SurveyDashboard';
import { CRMKanban } from './components/CRMKanban';
import { CompanyDashboard } from './components/CompanyDashboard';
import { IntelligentMap } from './components/IntelligentMap';
import { AIDashboard } from './components/AIDashboard';
import { HydricDashboard } from './components/HydricDashboard';
import { RiskDashboard } from './components/RiskDashboard';
import { WasteDashboard } from './components/WasteDashboard';
import { ReportsDashboard } from './components/ReportsDashboard';
import { AccessGate } from './components/AccessGate';
import { AdminPanel } from './components/AdminPanel';
import { requestAccess, getAccessRequest, isAdminEmail } from './lib/access';
import type { AccessStatus, UserRole } from './lib/access';

const TAB_LABELS: Record<string, string> = {
  dashboard:   'Geral',
  surveys:     'Vistorias',
  units:       'Unidades',
  diagnostics: 'IA',
  crm:         'CRM',
  map:         'Mapa Inteligente',
  hydric:      'Consumo Hídrico',
  waste:       'Resíduos',
  risks:       'Riscos',
  reports:     'Relatórios',
};

export default function App() {
  const [user, setUser]                               = useState<User | null>(null);
  const [units, setUnits]                             = useState<UnitIntelligence[]>([]);
  const [selectedUnit, setSelectedUnit]               = useState<UnitIntelligence | null>(null);
  const [diagnosis, setDiagnosis]                     = useState<DiagnosisState>({ status: 'idle' });
  const [searchTerm, setSearchTerm]                   = useState('');
  const [isSurveyOpen, setIsSurveyOpen]               = useState(false);
  const [isAddUnitOpen, setIsAddUnitOpen]             = useState(false);
  const [unitSurveys, setUnitSurveys]                 = useState<TechnicalSurvey[]>([]);
  const [activeTab, setActiveTab]                     = useState('dashboard');
  const [accessStatus, setAccessStatus]               = useState<AccessStatus | 'loading' | 'admin'>('loading');
  const [authChecked, setAuthChecked]                 = useState(false);
  const [tenantId, setTenantId]                       = useState<string | null>(null);
  const [userRole, setUserRole]                       = useState<UserRole | null>(null);
  const [isAdminPanelOpen, setIsAdminPanelOpen]       = useState(false);
  const [pendingAccess, setPendingAccess]             = useState(0);
  const [newContacts, setNewContacts]                 = useState(0);
  const [contactsSeenAt, setContactsSeenAt]           = useState<string>(() => {
    try { return localStorage.getItem('aq_contacts_seen') ?? ''; } catch { return ''; }
  });

  // Admin: acompanha em tempo real os pedidos de acesso pendentes e os pedidos
  // de diagnóstico do site que chegaram desde a última vez que o painel foi aberto.
  useEffect(() => {
    if (accessStatus !== 'admin') { setPendingAccess(0); setNewContacts(0); return; }
    const stopAccess = onSnapshot(
      query(collection(db, 'accessRequests'), where('status', '==', 'pending')),
      snap => setPendingAccess(snap.size),
      err => console.error('[Aquvaris] Pedidos de acesso:', err),
    );
    const stopContacts = onSnapshot(
      collection(db, 'contactRequests'),
      snap => setNewContacts(snap.docs.filter(d => {
        const c = d.data().createdAt;
        const iso = c?.toDate ? c.toDate().toISOString() : String(c ?? '');
        return !contactsSeenAt || iso > contactsSeenAt;
      }).length),
      err => console.error('[Aquvaris] Pedidos de diagnóstico:', err),
    );
    return () => { stopAccess(); stopContacts(); };
  }, [accessStatus, contactsSeenAt]);

  const openAdminPanel = () => {
    setIsAdminPanelOpen(true);
    const now = new Date().toISOString();
    setContactsSeenAt(now);
    try { localStorage.setItem('aq_contacts_seen', now); } catch { /* sem armazenamento: o aviso volta ao recarregar */ }
  };
  const adminAlerts = pendingAccess + newContacts;

  useEffect(() => {
    testFirestoreConnection();
    let stopSnapshot: (() => void) | null = null;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      // Troca de conta no mesmo navegador: nada da conta anterior pode continuar na tela.
      setUnits([]);
      setSelectedUnit(null);
      setIsSurveyOpen(false);
      setIsAddUnitOpen(false);
      setIsAdminPanelOpen(false);
      setActiveTab('dashboard');
      setDiagnosis({ status: 'idle' });
      setUser(currentUser);
      setAuthChecked(true);
      if (stopSnapshot) { stopSnapshot(); stopSnapshot = null; }
      if (currentUser) {
        await requestAccess(
          currentUser.uid,
          currentUser.email!,
          currentUser.displayName || 'Usuário',
          currentUser.photoURL || undefined,
        );
        const access = await getAccessRequest(currentUser.uid);
        setTenantId(access?.tenantId ?? null);
        setUserRole(access?.role ?? null);
        if (isAdminEmail(currentUser.email!)) {
          setAccessStatus('admin');
        } else {
          setAccessStatus(access?.status || 'pending');
        }
        if (access?.status === 'approved' || isAdminEmail(currentUser.email!)) {
          // Admin vê todas as unidades; usuário com empresa vê as da empresa;
          // sem empresa, só as que ele mesmo cadastrou.
          const myTenant = access?.tenantId ?? null;
          const q = isAdminEmail(currentUser.email!)
            ? query(collection(db, 'units'))
            : myTenant
              ? query(collection(db, 'units'), where('tenantId', '==', myTenant))
              : query(collection(db, 'units'), where('ownerId', '==', currentUser.uid));
          stopSnapshot = onSnapshot(q, (snapshot) => {
            const fetchedUnits = snapshot.docs.map(d => ({
              id: d.id,
              ...d.data()
            } as UnitIntelligence));
            setUnits(fetchedUnits);
          }, (error) => {
            if (error.message.includes('permissions') && !auth.currentUser) return;
            console.error('Firestore Error:', error);
          });
        }
      } else {
        setAccessStatus('loading');
        setTenantId(null);
        setUserRole(null);
      }
    });
    return () => { unsubscribe(); if (stopSnapshot) stopSnapshot(); };
  }, []);

  useEffect(() => {
    if (user && selectedUnit) {
      const q = query(collection(db, 'surveys'), where('unitId', '==', selectedUnit.id));
      const stop = onSnapshot(q, (snapshot) => {
        setUnitSurveys(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as TechnicalSurvey)));
      });
      return () => stop();
    } else {
      setUnitSurveys([]);
    }
  }, [user, selectedUnit]);

  const filteredUnits = useMemo(() => {
    return units.filter(u =>
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.address.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [units, searchTerm]);

  const recentAlerts = useMemo(() =>
    units.flatMap(u => u.alerts.map(a => ({ ...a, unit: u.name })))
      .sort((a, b) => (b.timestamp ?? '').localeCompare(a.timestamp ?? ''))
      .slice(0, 6),
  [units]);

  const getDiagnostic = async () => {
    // Usa a unidade selecionada; no painel geral (sem seleção), usa a primeira.
    const target = selectedUnit ?? units[0];
    if (!target) return;
    setDiagnosis({ status: 'loading', unitName: target.name });
    try {
      const survey = await fetchLatestSurvey(target.id);
      const basis = describeBasis(target, survey?.timestamp);
      if (basis.length === 0) { setDiagnosis({ status: 'no-data', unitName: target.name }); return; }
      const result = await generateEnvironmentalDiagnostic(target, survey);
      setDiagnosis({ status: 'done', unitName: target.name, basis, at: new Date().toLocaleString('pt-BR'), result });
    } catch (err) {
      console.error('[Aquvaris] Resumo com IA falhou:', err);
      setDiagnosis({ status: 'error', unitName: target.name, reason: aiFailureReason(err) });
    }
  };

  const highRisk = countRisk(units, EnvironmentalRisk.HIGH, EnvironmentalRisk.CRITICAL);
  const avgScore = averageScore(units);

  const startSurveyForUnit = (unit: UnitIntelligence) => {
    setSelectedUnit(unit);
    setIsSurveyOpen(true);
  };

  // Visitante sem login vê a página pública, não o painel vazio.
  if (!authChecked) {
    return <div className="h-screen w-full bg-[#080C14]" />;
  }
  if (!user) {
    return <Landing />;
  }

  if (user && accessStatus !== 'approved' && accessStatus !== 'admin' && accessStatus !== 'loading') {
    return <AccessGate user={user} status={accessStatus as 'pending' | 'rejected'} />;
  }

  return (
    <div className="flex flex-col lg:flex-row h-screen w-full bg-[#080C14] text-[#F8FAFC] font-sans selection:bg-emerald-500 selection:text-white overflow-hidden">
      <Sidebar
        isAdmin={accessStatus === 'admin'}
        onAddUnit={() => setIsAddUnitOpen(true)}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <main className="flex-1 flex flex-col overflow-hidden relative pb-20 lg:pb-0">
        <header className="h-16 lg:h-20 border-b border-white/5 bg-[#0B1118]/80 backdrop-blur-md px-6 lg:px-8 flex items-center justify-between z-10 shrink-0">
          <div className="flex flex-col">
            <h2 className="text-lg lg:text-xl font-bold tracking-tight uppercase leading-none">
              {TAB_LABELS[activeTab] || 'Sistema'}
            </h2>
            <p className="hidden xs:block text-[9px] font-mono text-gray-500 uppercase tracking-widest mt-1 opacity-60">Intelligence Hub</p>
          </div>
          <div className="flex items-center gap-3 lg:gap-6">
            <div className="hidden lg:relative lg:group lg:block">
              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:text-emerald-400 transition-colors" />
              <input
                type="text"
                placeholder="Pesquisar território..."
                className="pl-12 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm focus:ring-1 focus:ring-emerald-500/50 outline-none w-72 transition-all placeholder:text-gray-600"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="hidden lg:block h-8 w-px bg-white/10" />
            <div className="flex items-center gap-3 lg:gap-4">
              {user ? (
                <div className="flex items-center gap-2 lg:gap-3 lg:pl-2">
                  <div className="text-right hidden sm:block">
                    <p className="text-[9px] font-mono text-emerald-400 leading-none mb-1 uppercase tracking-tighter">Analista</p>
                    <p className="text-sm font-semibold truncate max-w-[120px]">{user.displayName || 'Bruna'}</p>
                  </div>
                  {accessStatus === 'admin' && (
                    <button
                      onClick={openAdminPanel}
                      className={`relative h-10 px-3 rounded-lg border flex items-center gap-2 transition-all text-xs font-semibold ${adminAlerts > 0 ? 'bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20' : 'bg-white/5 border-white/10 hover:bg-emerald-500/10 hover:text-emerald-400'}`}
                      title="Painel Admin: pedidos de acesso e de diagnóstico"
                      aria-label={adminAlerts > 0 ? `Painel Admin, ${adminAlerts} pendentes` : 'Painel Admin'}
                    >
                      <Settings size={16} aria-hidden="true" />
                      <span className="hidden md:inline">Admin</span>
                      {adminAlerts > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                          {adminAlerts}
                        </span>
                      )}
                    </button>
                  )}
                  <button
                    onClick={() => logout()}
                    className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center hover:bg-rose-500/10 hover:text-rose-500 transition-all active:scale-95"
                  >
                    <LogOut size={18} />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => loginWithGoogle()}
                  className="flex items-center gap-2 bg-emerald-500 text-white px-4 lg:px-5 py-2 rounded-lg text-[10px] lg:text-sm font-bold uppercase tracking-wider hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-500/20 active:scale-95"
                >
                  <LogIn size={18} />
                  <span className="hidden xs:inline">Acessar</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {accessStatus === 'admin' && adminAlerts > 0 && !isAdminPanelOpen && (
          <div role="status" className="mx-4 lg:mx-8 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            <span>
              {pendingAccess > 0 && <><strong>{pendingAccess}</strong> {pendingAccess === 1 ? 'pedido de acesso aguarda' : 'pedidos de acesso aguardam'} aprovação</>}
              {pendingAccess > 0 && newContacts > 0 && ' · '}
              {newContacts > 0 && <><strong>{newContacts}</strong> {newContacts === 1 ? 'novo pedido de diagnóstico' : 'novos pedidos de diagnóstico'} pelo site</>}
            </span>
            <button onClick={openAdminPanel} className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#1a1206] hover:bg-amber-300">
              Abrir painel admin
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <div className="flex-1 overflow-auto p-4 lg:p-8 space-y-6 lg:space-y-8 scrollbar-hide">
            <header className="flex items-center justify-between">
              <div>
                <h1 className="text-xl lg:text-2xl font-bold tracking-tight">Visão Geral</h1>
                <p className="text-xs lg:text-sm text-slate-400">Panorama ambiental inteligente</p>
              </div>
              <button
                onClick={() => setActiveTab('surveys')}
                className="hidden sm:block rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-bold uppercase tracking-widest text-black hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 active:scale-95"
              >
                Inspecionar
              </button>
            </header>
            <section className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 lg:gap-4 font-mono">
              <MetricCard title="Unidades" value={units.length.toString()} status={units.length ? 'Cadastradas' : 'Nenhuma ainda'} />
              <MetricCard title="Consumo Hídrico" value="—" status="Sem dados" />
              <MetricCard title="Risco Amb." value={highRisk.toString()} status="Alto ou crítico" alert={highRisk > 0} />
              <MetricCard title="Alertas" value={units.reduce((acc, u) => acc + u.alerts.length, 0).toString()} status="Ativos" alert={units.some(u => u.alerts.length > 0)} />
              <MetricCard title="Score Médio" value={avgScore === null ? '—' : `${avgScore}/100`} status={avgScore === null ? 'Nenhuma unidade avaliada' : 'Unidades avaliadas'} />
            </section>
            <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="xl:col-span-2 overflow-hidden rounded-2xl border border-white/5">
                <EnvironmentalMap units={units} />
              </div>
              <GlassCard className="flex flex-col h-[400px] xl:h-auto">
                <h2 className="text-lg font-bold mb-5 tracking-tight">Alertas Recentes</h2>
                <div className="space-y-3 flex-1 overflow-y-auto scrollbar-hide">
                  {recentAlerts.length === 0 ? (
                    <p className="text-xs text-slate-400">Nenhum alerta registrado. Os alertas aparecem aqui quando uma unidade cadastrada gera um.</p>
                  ) : recentAlerts.map((alert, index) => (
                    <div key={index} className="rounded-xl bg-white/5 p-4 border border-white/5 hover:border-white/10 transition-colors">
                      <p className="text-[11px] lg:text-xs font-bold leading-none text-amber-300 mb-1">{alert.message}</p>
                      <p className="text-[10px] text-slate-400 font-mono uppercase tracking-tighter opacity-60 truncate">{alert.unit}</p>
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => setActiveTab('risks')}
                  className="mt-4 w-full py-2 text-[10px] font-mono text-emerald-400 uppercase tracking-widest border border-emerald-500/10 rounded-lg hover:bg-emerald-500/5 transition-colors"
                >
                  Ver Incidentes
                </button>
              </GlassCard>
            </section>
            <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 pb-8">
              <AIDiagnosis state={diagnosis} hasUnits={units.length > 0} onExecute={getDiagnostic} />
              <GlassCard>
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-lg font-bold tracking-tight">Etapas da Vistoria</h2>
                  <button onClick={() => setActiveTab('surveys')} className="text-[9px] font-mono text-emerald-400 hover:underline uppercase tracking-widest">
                    Abrir Auditoria
                  </button>
                </div>
                <div className="space-y-2 cursor-pointer" onClick={() => setActiveTab('surveys')}>
                  {["Identificação", "Território", "Água", "Resíduos"].map((layer, index) => (
                    <div key={index} className="flex items-center justify-between rounded-xl bg-white/5 p-3 lg:p-4 border border-white/5 group hover:border-white/10 transition-all">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-[10px] font-mono text-emerald-400 border border-white/5 shrink-0">
                          {index + 1}
                        </div>
                        <p className="text-xs lg:text-sm font-semibold text-white uppercase tracking-tight">{layer}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </section>
          </div>
        )}

        {activeTab === 'surveys'     && <SurveyDashboard units={units} onStartSurvey={startSurveyForUnit} refreshKey={isSurveyOpen} />}
        {activeTab === 'units'       && <CompanyDashboard units={units} onAddUnit={() => setIsAddUnitOpen(true)} onSelectUnit={(unit) => { setSelectedUnit(unit); setActiveTab('surveys'); }} />}
        {activeTab === 'diagnostics' && <AIDashboard units={units} onStartSurvey={startSurveyForUnit} usageScope={user && accessStatus !== 'admin' ? aiScope(tenantId, user.uid) : null} />}
        {activeTab === 'map'         && <IntelligentMap units={units} onSelectUnit={(unit) => { setSelectedUnit(unit); setActiveTab('units'); }} />}
        {activeTab === 'hydric'      && <HydricDashboard units={units} refreshKey={isSurveyOpen} />}
        {activeTab === 'waste'       && <WasteDashboard units={units} />}
        {activeTab === 'risks'       && <RiskDashboard units={units} onStartSurvey={startSurveyForUnit} showExamples={accessStatus === 'admin'} />}
        {activeTab === 'reports' && accessStatus === 'admin' && <ReportsDashboard units={units} />}
        {activeTab === 'crm' && user && accessStatus === 'admin' && (
          <CRMKanban
            userId={user.uid}
            tenantId={tenantId}
            isAdmin
          />
        )}
        {!['dashboard','surveys','units','diagnostics','map','hydric','waste','risks','reports','crm'].includes(activeTab) && (
          <div className="flex-1 flex items-center justify-center opacity-30">
            <div className="text-center group">
              <Settings className="mx-auto mb-4 group-hover:rotate-45 transition-transform" size={48} />
              <p className="text-sm font-mono uppercase tracking-[0.4em]">Selecione uma opção no menu</p>
            </div>
          </div>
        )}
      </main>

      {isSurveyOpen && selectedUnit && (
        <SurveyForm
          unit={selectedUnit}
          onClose={() => setIsSurveyOpen(false)}
          onSaved={() => setIsSurveyOpen(false)}
        />
      )}
      {isAddUnitOpen && (
        <AddUnitForm tenantId={tenantId} onClose={() => setIsAddUnitOpen(false)} onSuccess={() => setIsAddUnitOpen(false)} />
      )}
      {isAdminPanelOpen && user && (
        <AdminPanel currentUser={user} onClose={() => setIsAdminPanelOpen(false)} />
      )}
    </div>
  );
}