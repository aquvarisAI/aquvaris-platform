import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  ShieldCheck, Factory, Building2, Leaf, ArrowRight, CheckCircle2,
  FileSpreadsheet, ClipboardCheck, Lock, Map as MapIcon, Loader2,
} from 'lucide-react';
import { db, loginWithGoogle } from '../lib/firebase';
import { loginErrorMessage } from '../lib/loginError';

// Página pública: o que um visitante vê antes de entrar na plataforma.
// Regra de conteúdo: só o que já existe aparece como "Hoje"; o resto é "Em desenvolvimento".

const SEGMENTS = [
  {
    icon: Factory,
    title: 'Indústria',
    text: 'Operações com licença ambiental, efluentes, emissões e resíduos industriais acompanhados pelo órgão ambiental.',
  },
  {
    icon: Building2,
    title: 'Serviços com muitas unidades',
    text: 'Empresas de manutenção, logística e facilities, com frota, equipes grandes e resíduos espalhados por vários endereços.',
  },
  {
    icon: Leaf,
    title: 'Gestores ambientais',
    text: 'Quem responde pelo dado ambiental da empresa e precisa provar de onde veio cada número.',
  },
];

const TODAY = [
  { icon: MapIcon, text: 'Cadastro das unidades da empresa, com mapa' },
  { icon: ClipboardCheck, text: 'Vistoria técnica guiada: identificação, território, água e resíduos' },
  { icon: Lock, text: 'Acesso aprovado um a um; cada empresa vê só os próprios dados' },
];

const IN_PROGRESS = [
  'Resumo com IA sobre os dados de cada unidade',
  'Importação das planilhas e relatórios que a empresa já usa',
  'Painéis de água e resíduos alimentados com os dados importados',
  'Conciliação dos manifestos de resíduos (MTR) da própria empresa',
];

const STEPS = [
  {
    n: '1',
    title: 'Diagnóstico de 30 minutos',
    text: 'Uma conversa para entender a operação, as obrigações ambientais e onde o dado hoje se perde.',
  },
  {
    n: '2',
    title: 'Conexão com os seus dados',
    text: 'Começamos pelo que você já tem: planilhas, relatórios e exportações do sistema que a empresa usa. Nada precisa ser redigitado.',
  },
  {
    n: '3',
    title: 'Painel com evidência',
    text: 'Os dados viram indicadores e alertas por unidade, e cada número continua ligado ao arquivo de onde veio.',
  },
];

/** O texto escolhido é o que aparece no painel de pedidos. As regras do banco aceitam até 60 caracteres. */
export const OTHER_SEGMENT = 'outro';
export const SEGMENT_OPTIONS = [
  { group: 'Indústria', items: [
    'Alimentos e bebidas', 'Tabaco', 'Química, petroquímica e plásticos', 'Borracha e pneus', 'Metalurgia e siderurgia',
    'Máquinas, veículos e equipamentos', 'Papel, celulose e madeira', 'Couro e calçados', 'Têxtil e confecção',
    'Farmacêutica e cosméticos', 'Cimento, cerâmica e vidro', 'Mineração', 'Outra indústria',
  ] },
  { group: 'Campo', items: ['Agricultura e pecuária', 'Cooperativa agroindustrial', 'Frigorífico e proteína animal', 'Silvicultura'] },
  { group: 'Infraestrutura', items: [
    'Água, esgoto e saneamento', 'Coleta, tratamento e destino de resíduos', 'Reciclagem e logística reversa', 'Energia',
    'Construção civil e incorporação', 'Transporte, logística e frota', 'Portos, aeroportos e rodovias',
  ] },
  { group: 'Serviços e comércio', items: [
    'Manutenção predial e facilities', 'Saúde: hospitais, clínicas e laboratórios', 'Educação: escolas e universidades',
    'Hotéis, restaurantes e eventos', 'Supermercados e varejo', 'Postos de combustível', 'Shoppings, condomínios e administradoras',
    'Tecnologia',
  ] },
  { group: 'Setor público e parceiros', items: [
    'Prefeitura ou órgão público', 'Consultoria ou engenharia ambiental', 'Bancos, seguros e investimentos',
    'Associação, sindicato ou entidade setorial', 'ONG ou instituto', 'Pesquisa e inovação',
  ] },
];

const EMPTY_FORM = { name: '', company: '', role: '', email: '', phone: '', segment: '', otherSegment: '', pain: '', website: '' };

export function Landing() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState('');

  const set = (k: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  // O login abre uma janela do Google. Se ela não abrir ou for recusada, a página diz o motivo.
  const login = async () => {
    setLoggingIn(true);
    setLoginError('');
    try {
      await loginWithGoogle();
    } catch (err) {
      setLoginError(loginErrorMessage((err as { code?: string })?.code));
    } finally {
      setLoggingIn(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      await addDoc(collection(db, 'contactRequests'), {
        name: form.name.trim().slice(0, 120),
        company: form.company.trim().slice(0, 160),
        role: form.role.trim().slice(0, 120),
        email: form.email.trim().slice(0, 160),
        phone: form.phone.trim().slice(0, 40),
        segment: (form.segment === OTHER_SEGMENT ? `Outro: ${form.otherSegment.trim()}` : form.segment).slice(0, 60),
        pain: form.pain.trim().slice(0, 1500),
        source: 'site',
        website: form.website, // campo anti-robô: as regras recusam se vier preenchido
        createdAt: serverTimestamp(),
      });
      setState('sent');
      setForm(EMPTY_FORM);
    } catch (err) {
      console.error('[Aquvaris] Pedido de diagnóstico falhou:', err);
      setState('error');
    }
  };

  const input = 'w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400';

  return (
    <div className="min-h-screen w-full overflow-y-auto bg-[#080C14] text-[#F8FAFC] font-sans">
      {/* Topo */}
      <header className="sticky top-0 z-20 border-b border-white/5 bg-[#080C14]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500">
              <ShieldCheck className="text-white" size={20} aria-hidden="true" />
            </div>
            <span className="font-bold tracking-tight">AQUVARIS AI</span>
          </div>
          <nav className="flex items-center gap-2 sm:gap-4">
            <a href="#como-funciona" className="hidden sm:inline text-sm text-slate-300 hover:text-white">Como funciona</a>
            <a href="#diagnostico" className="hidden sm:inline text-sm text-slate-300 hover:text-white">Diagnóstico</a>
            <button
              onClick={login} disabled={loggingIn}
              className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/5"
            >
              {loggingIn ? 'Entrando…' : 'Entrar'}
            </button>
          </nav>
        </div>
        {loginError && (
          <p role="alert" className="border-t border-amber-500/30 bg-amber-500/10 px-6 py-3 text-center text-sm text-amber-100">{loginError}</p>
        )}
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 lg:pt-24">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">Inteligência ambiental aplicada</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight tracking-tight lg:text-6xl">
          Dados ambientais.<br />Decisões com evidência.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-300">
          A Aquvaris reúne os dados ambientais da sua operação, como água, resíduos e vistorias,
          num só lugar, e mantém cada número ligado à sua origem.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#diagnostico" className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 font-semibold text-[#04140D] hover:bg-emerald-400">
            Agendar diagnóstico de 30 min <ArrowRight size={18} aria-hidden="true" />
          </a>
          <button onClick={login} disabled={loggingIn} className="rounded-lg border border-white/15 px-5 py-3 font-semibold hover:bg-white/5">
            {loggingIn ? 'Entrando…' : 'Já sou cliente'}
          </button>
        </div>
      </section>

      {/* Para quem */}
      <section className="border-t border-white/5 bg-[#0B1118]">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-2xl font-bold tracking-tight">Para quem é</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {SEGMENTS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <Icon className="text-emerald-400" size={24} aria-hidden="true" />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-2xl font-bold tracking-tight">Como funciona</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="rounded-2xl border border-white/10 p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 font-bold text-emerald-300">{s.n}</span>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-10 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] p-6 lg:p-8">
          <div className="flex items-start gap-4">
            <FileSpreadsheet className="mt-1 shrink-0 text-emerald-400" size={24} aria-hidden="true" />
            <div>
              <h3 className="font-semibold">Como a IA usa os seus dados</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                A IA não é a fonte da verdade. Ela lê os dados estruturados da sua operação e responde
                apontando de onde veio cada informação. Os dados de uma empresa nunca aparecem para outra.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Hoje x em desenvolvimento */}
      <section className="border-t border-white/5 bg-[#0B1118]">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">O que a plataforma já faz</h2>
            <ul className="mt-6 space-y-4">
              {TODAY.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-sm text-slate-200">
                  <Icon className="mt-0.5 shrink-0 text-emerald-400" size={18} aria-hidden="true" />{text}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Em desenvolvimento</h2>
            <ul className="mt-6 space-y-4">
              {IN_PROGRESS.map((t) => (
                <li key={t} className="flex items-start gap-3 text-sm text-slate-400">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full border border-slate-400" aria-hidden="true" />{t}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Case */}
      <section className="mx-auto max-w-6xl px-6 py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">Piloto</p>
        <h2 className="mt-3 text-2xl font-bold tracking-tight">30 dias dentro de uma operação de manutenção</h2>
        <p className="mt-4 max-w-3xl leading-relaxed text-slate-300">
          A SLM, de Blumenau (SC), mantém escolas, hospitais e postos de saúde. No piloto de 30 dias,
          vamos olhar os dados de frota e resíduos da operação para entender o que a empresa já mede
          e o que ainda não aparece em nenhum relatório.
        </p>
      </section>

      {/* Formulário */}
      <section id="diagnostico" className="border-t border-white/5 bg-[#0B1118]">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Agende um diagnóstico de 30 minutos</h2>
            <p className="mt-4 leading-relaxed text-slate-300">
              Conte em poucas linhas como é a operação e qual dado ambiental mais preocupa hoje.
              Retornamos para marcar a conversa.
            </p>
          </div>

          {state === 'sent' ? (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6" role="status">
              <CheckCircle2 className="shrink-0 text-emerald-400" aria-hidden="true" />
              <p className="text-sm text-emerald-100">Pedido recebido. Vamos entrar em contato para marcar o diagnóstico.</p>
            </div>
          ) : (
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              {/* Campo anti-robô: invisível para pessoas e leitores de tela. */}
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                <label>Site<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
              </div>
              <label className="space-y-1.5 text-xs text-slate-400">Nome
                <input required className={input} value={form.name} onChange={set('name')} autoComplete="name" />
              </label>
              <label className="space-y-1.5 text-xs text-slate-400">Empresa
                <input required className={input} value={form.company} onChange={set('company')} autoComplete="organization" />
              </label>
              <label className="space-y-1.5 text-xs text-slate-400">Cargo
                <input className={input} value={form.role} onChange={set('role')} autoComplete="organization-title" />
              </label>
              <label className="space-y-1.5 text-xs text-slate-400">E-mail
                <input required type="email" className={input} value={form.email} onChange={set('email')} autoComplete="email" />
              </label>
              <label className="space-y-1.5 text-xs text-slate-400">Telefone ou WhatsApp
                <input className={input} value={form.phone} onChange={set('phone')} autoComplete="tel" />
              </label>
              <label className="space-y-1.5 text-xs text-slate-400">Segmento
                <select className={input} value={form.segment} onChange={set('segment')}>
                  <option value="">Escolha</option>
                  {SEGMENT_OPTIONS.map(({ group, items }) => (
                    <optgroup key={group} label={group}>
                      {items.map((item) => <option key={item} value={item}>{item}</option>)}
                    </optgroup>
                  ))}
                  <option value={OTHER_SEGMENT}>Outro segmento</option>
                </select>
              </label>
              {form.segment === OTHER_SEGMENT && (
                <label className="space-y-1.5 text-xs text-slate-400 sm:col-span-2">Qual segmento?
                  <input className={input} required maxLength={50} value={form.otherSegment} onChange={set('otherSegment')} />
                </label>
              )}
              <label className="space-y-1.5 text-xs text-slate-400 sm:col-span-2">Qual dado ambiental mais preocupa hoje?
                <textarea rows={4} className={input} value={form.pain} onChange={set('pain')} />
              </label>
              {state === 'error' && (
                <p className="text-sm text-red-300 sm:col-span-2" role="alert">
                  Não foi possível enviar agora. Tente de novo em alguns minutos.
                </p>
              )}
              <button
                type="submit"
                disabled={state === 'sending'}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 font-semibold text-[#04140D] hover:bg-emerald-400 disabled:opacity-60 sm:col-span-2"
              >
                {state === 'sending' && <Loader2 className="animate-spin" size={18} aria-hidden="true" />}
                Pedir diagnóstico
              </button>
            </form>
          )}
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-6 text-xs text-slate-400">
          <span>Aquvaris AI · Santa Cruz do Sul, RS</span>
          <span>Dados ambientais. Decisões com evidência.</span>
        </div>
      </footer>
    </div>
  );
}
