import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

/** O mesmo valor está em api/gemini.ts e em firestore.rules (há um teste que confere). */
export const DEFAULT_AI_LIMIT = 100;

// Preço de tabela do gemini-3.6-flash em 30/12/2026, em dólar por milhão de tokens.
const USD_PER_M_INPUT = 1.5;
const USD_PER_M_OUTPUT = 7.5;

export interface AIUsage { count: number; inputTokens: number; outputTokens: number; limit: number }

export const aiScope = (tenantId: string | null | undefined, uid: string) => (tenantId ? `t_${tenantId}` : `u_${uid}`);

export const currentMonth = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);

export const estimateCostUSD = (u: Pick<AIUsage, 'inputTokens' | 'outputTokens'>) =>
  (u.inputTokens * USD_PER_M_INPUT + u.outputTokens * USD_PER_M_OUTPUT) / 1_000_000;

export async function fetchAIUsage(scope: string, month = currentMonth()): Promise<AIUsage> {
  const [usage, limit] = await Promise.all([
    getDoc(doc(db, 'aiUsage', scope, 'months', month)),
    getDoc(doc(db, 'aiLimits', scope)),
  ]);
  const d = usage.data() ?? {};
  return {
    count: d.count ?? 0,
    inputTokens: d.inputTokens ?? 0,
    outputTokens: d.outputTokens ?? 0,
    limit: limit.data()?.limit ?? DEFAULT_AI_LIMIT,
  };
}

/** Só a administradora consegue gravar (regras do banco). */
export const saveAILimit = (scope: string, limit: number) =>
  setDoc(doc(db, 'aiLimits', scope), { limit, updatedAt: serverTimestamp() });
