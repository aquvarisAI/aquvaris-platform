/**
 * api/gemini.ts — Função serverless (Vercel)
 * Aquvaris AI — chamadas ao Gemini feitas SOMENTE no servidor.
 *
 * Por que existe:
 *   Antes, a chave do Gemini ia para o navegador (variável VITE_*), ficando
 *   visível no JavaScript público do site. Agora a chave fica só aqui,
 *   na variável de ambiente GEMINI_API_KEY (sem o prefixo VITE_).
 *
 * Segurança:
 *   1. Exige login: o frontend envia o ID token do Firebase no header
 *      Authorization: Bearer <token>.
 *   2. Exige acesso aprovado: o servidor lê accessRequests/{uid} no Firestore
 *      usando o PRÓPRIO token do usuário. O Firestore valida a assinatura do
 *      token e as regras de segurança — se o token for falso ou o uid não
 *      bater, a leitura é negada. Não precisa de conta de serviço.
 *   3. O prompt é montado aqui, não no navegador: ninguém consegue usar este
 *      endpoint para fazer perguntas arbitrárias ao Gemini na sua cota.
 *
 * Variáveis de ambiente (Vercel → Settings → Environment Variables):
 *   GEMINI_API_KEY          (obrigatória)
 *   FIREBASE_PROJECT_ID     (opcional, padrão abaixo)
 *   FIRESTORE_DATABASE_ID   (opcional, padrão abaixo)
 */

import { GoogleGenAI, type Part } from '@google/genai';

const MODEL = 'gemini-2.0-flash';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0303955922';
const DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-d8274490-2405-4936-9322-cfc7a0ad7bb2';

const MAX_IMAGES = 4;
// Vercel limita o corpo da requisição a 4,5 MB: 4 imagens × 1 MB cabem com folga
const MAX_IMAGE_CHARS = 1_000_000; // ~750 KB por imagem em base64
const MAX_TEXT = 2000;

// ── Tipos mínimos (evita dependência de @vercel/node) ───────────────────────
interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}
interface Res {
  status(code: number): Res;
  json(data: unknown): void;
  setHeader(name: string, value: string): void;
}

// ── Helpers ────────────────────────────────────────────────────────────────
function str(v: unknown, max = MAX_TEXT): string {
  if (v === null || v === undefined) return 'não informado';
  return String(v).slice(0, max);
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Lê o uid do token (sem confiar nele — quem valida é o Firestore). */
function uidFromToken(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    const uid = payload?.user_id ?? payload?.sub;
    return typeof uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(uid) ? uid : null;
  } catch {
    return null;
  }
}

/** Confirma que o token é válido e que o usuário está aprovado. */
async function isApprovedUser(token: string): Promise<boolean> {
  const uid = uidFromToken(token);
  if (!uid) return false;

  const url =
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}` +
    `/databases/${DATABASE_ID}/documents/accessRequests/${uid}`;

  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return false;

  const doc = (await r.json()) as { fields?: { status?: { stringValue?: string } } };
  return doc.fields?.status?.stringValue === 'approved';
}

/** Converte "data:image/png;base64,AAAA" em { mimeType, data }. */
function parseDataUrl(s: unknown): { mimeType: string; data: string } | null {
  if (typeof s !== 'string' || s.length > MAX_IMAGE_CHARS) return null;
  const m = s.match(/^data:(image\/(?:jpeg|png|webp|heic|heif));base64,([A-Za-z0-9+/=]+)$/);
  if (m) return { mimeType: m[1], data: m[2] };
  // aceita base64 puro (assume JPEG)
  if (/^[A-Za-z0-9+/=]+$/.test(s)) return { mimeType: 'image/jpeg', data: s };
  return null;
}

// ── Prompts (montados no servidor) ─────────────────────────────────────────
function buildDiagnosticPrompt(body: any): string {
  const unit = body?.unit ?? {};
  const survey = body?.survey ?? null;
  const score = body?.score ?? null;

  const total = num(score?.total) ?? num(unit?.currentScore);
  const anomalies: string[] = Array.isArray(score?.anomalies)
    ? score.anomalies.slice(0, 20).map((a: unknown) => str(a, 300))
    : [];

  const breakdown = score
    ? `- Risco Ambiental: ${str(score.risk)}/100 (peso 30%)
- Camada Hídrica: ${str(score.hydric)}/100 (peso 25%)
- Camada Resíduos: ${str(score.waste)}/100 (peso 20%)
- Camada Energia: ${str(score.energy)}/100 (peso 15%)
- Camada Territorial: ${str(score.territorial)}/100 (peso 10%)`
    : '- Sem vistoria registrada: breakdown por camada indisponível';

  const surveyBlock = survey
    ? `- Vazamento observado: ${survey.hydric?.observedLeaks ? 'SIM' : 'NÃO'}
- Consumo hídrico registrado: ${str(survey.hydric?.meterReading)} m³
- Consumo noturno: ${str(survey.hydric?.nightlyMeterReading)} m³
- Leitura energética: ${str(survey.energy?.kwhReading)} kWh
- Taxa de ocupação: ${str(survey.energy?.occupancyRate)}%
- Score de segregação de resíduos: ${str(survey.waste?.segregationScore)}/100
- Categoria de risco: ${str(survey.risk?.riskCategory)}
- Observações técnicas: ${str(survey.technicalNotes)}`
    : '- Nenhuma vistoria registrada para esta unidade';

  return `
Você é o motor de diagnóstico ambiental da Aquvaris AI. Analise os dados abaixo e gere um diagnóstico técnico-operacional preciso.
Use APENAS os dados fornecidos. Se faltarem dados, diga isso — não invente valores.

## Dados da Unidade
- Nome: ${str(unit.name, 200)}
- Endereço: ${str(unit.address, 500)}
- Score Ambiental Atual: ${total ?? 'não informado'}/100 (${str(score?.riskLevel ?? unit.risk, 20)})

## Breakdown do Score
${breakdown}

## Anomalias Detectadas Automaticamente
${anomalies.length ? anomalies.map((a) => `- ${a}`).join('\n') : '- Nenhuma anomalia registrada'}

## Dados da Vistoria
${surveyBlock}

## Instruções de Output
Responda APENAS com um JSON válido, sem markdown:

{
  "summary": "resumo executivo em 1-2 frases, direto e acionável",
  "anomalies": ["anomalia 1", "anomalia 2"],
  "recommendations": ["recomendação 1 priorizada", "recomendação 2"],
  "confidence": número entre 0 e 100,
  "urgency": "immediate" | "short_term" | "monitoring" | "normal"
}

Regras:
- summary: máximo 2 frases
- anomalies: apenas as reais, com dados concretos quando disponíveis
- recommendations: ordenadas por urgência, máximo 4
- confidence: reflita a completude dos dados (sem vistoria = confiança baixa)
- urgency: "immediate" se score < 40, "short_term" se 40-59, "monitoring" se 60-79, "normal" se >= 80
`;
}

const EVIDENCE_PROMPT = (context: string) => `Você é um inspetor ambiental especializado em análise de evidências visuais de campo.

Contexto da vistoria: ${context}

Analise as imagens fornecidas e identifique:
1. Evidências visíveis de problemas ambientais (vazamentos, corrosão, descarte irregular, efluentes, etc.)
2. Condição geral das instalações relevantes para conformidade ambiental
3. Risco visual imediato (se houver)

Seja técnico e preciso. Máximo 150 palavras. Foque em achados acionáveis. Não descreva o que não está visível.`;

// ── Handler ────────────────────────────────────────────────────────────────
export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY não configurada no servidor' });
  }

  const auth = req.headers['authorization'];
  const token = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Login necessário' });

  try {
    if (!(await isApprovedUser(token))) {
      return res.status(403).json({ error: 'Acesso não aprovado' });
    }
  } catch {
    return res.status(503).json({ error: 'Não foi possível verificar o acesso' });
  }

  const body: any = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {};
  const ai = new GoogleGenAI({ apiKey });

  try {
    if (body.kind === 'diagnostic') {
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: buildDiagnosticPrompt(body),
        config: { responseMimeType: 'application/json' },
      });
      const text = (response.text ?? '').replace(/```json|```/g, '').trim();
      return res.status(200).json(JSON.parse(text));
    }

    if (body.kind === 'evidence') {
      const raw: unknown[] = Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES) : [];
      const images = raw.map(parseDataUrl).filter((x): x is { mimeType: string; data: string } => !!x);
      if (!images.length) return res.status(400).json({ error: 'Nenhuma imagem válida' });

      const parts: Part[] = [
        { text: EVIDENCE_PROMPT(str(body.context)) },
        ...images.map((img) => ({ inlineData: img })),
      ];
      const response = await ai.models.generateContent({ model: MODEL, contents: { parts } });
      return res.status(200).json({ text: response.text?.trim() ?? '' });
    }

    return res.status(400).json({ error: 'kind inválido' });
  } catch (err) {
    console.error('[aquvaris/api/gemini]', err);
    return res.status(502).json({ error: 'Falha ao consultar o Gemini' });
  }
}
