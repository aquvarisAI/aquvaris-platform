import { useEffect, useState } from 'react';
import type { AccessRequest } from '../lib/access';
import { aiScope, currentMonth, estimateCostUSD, fetchAIUsage, saveAILimit, type AIUsage } from '../lib/aiUsage';

interface Row { scope: string; name: string; isAdmin: boolean; usage: AIUsage }

/** Uso da IA no mês, por empresa. Quem não tem empresa aparece pelo próprio nome. */
export function AIUsagePanel({ requests }: { requests: AccessRequest[] }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    const accounts = new Map<string, { name: string; isAdmin: boolean }>();
    for (const r of requests.filter((x) => x.status === 'approved')) {
      accounts.set(aiScope(r.tenantId, r.uid), { name: r.companyName || r.displayName || r.email, isAdmin: r.role === 'admin' });
    }
    try {
      setRows(await Promise.all([...accounts].map(async ([scope, a]) => ({ scope, ...a, usage: await fetchAIUsage(scope) }))));
    } catch (err) {
      console.error('[Aquvaris] Uso da IA:', err);
      setMessage('Não foi possível carregar o uso da IA.');
    }
  };
  useEffect(() => { load(); }, [requests]);

  const save = async (row: Row) => {
    const text = (draft[row.scope] ?? '').trim();
    const limit = Number(text);
    if (!/^\d+$/.test(text) || limit > 10000) { setMessage('Use um número inteiro de 0 a 10.000.'); return; }
    try {
      await saveAILimit(row.scope, limit);
      setDraft({ ...draft, [row.scope]: '' });
      setMessage(`Limite de ${row.name}: ${limit} análises por mês.`);
      await load();
    } catch (err) {
      console.error('[Aquvaris] Limite da IA:', err);
      setMessage('Não foi possível salvar o limite. Tente de novo.');
    }
  };

  const [year, month] = currentMonth().split('-');
  return (
    <section className="p-4 border-b border-white/5 space-y-3">
      <h3 className="text-white font-semibold text-sm">Uso da IA em {month}/{year}</h3>
      {message && <p role="status" className="text-xs text-amber-200">{message}</p>}
      {rows?.map((row) => (
        <div key={row.scope} className="flex flex-wrap items-center justify-between gap-3 bg-white/5 border border-white/5 rounded-xl p-4 text-sm">
          <div>
            <p className="text-white font-semibold">{row.name}{row.isAdmin ? ' (você, sem limite)' : ''}</p>
            <p className="mt-1 text-xs text-slate-300">
              {row.usage.count}{row.isAdmin ? '' : ` de ${row.usage.limit}`} análises
              {' · '}{(row.usage.inputTokens + row.usage.outputTokens).toLocaleString('pt-BR')} tokens
              {' · '}cerca de US$ {estimateCostUSD(row.usage).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          {!row.isAdmin && (
            <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save(row); }}>
              <label className="text-xs text-slate-400">Novo limite
                <input
                  inputMode="numeric" value={draft[row.scope] ?? ''} placeholder={String(row.usage.limit)}
                  onChange={(e) => setDraft({ ...draft, [row.scope]: e.target.value })}
                  className="mt-1 block w-24 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm text-white"
                />
              </label>
              <button className="rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-bold text-emerald-400 hover:bg-emerald-500/10">Salvar</button>
            </form>
          )}
        </div>
      ))}
      <p className="text-xs text-slate-400">Custo estimado pelo preço de tabela do Google. Tentativas que falham também contam como análise.</p>
    </section>
  );
}
