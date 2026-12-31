/**
 * geminiService.ts
 * Aquvaris AI — Motor de Inteligência Ambiental
 *
 * Responsabilidades:
 * - Calcular o Score Ambiental Preditivo com base nas 5 camadas operacionais
 * - Gerar diagnóstico técnico via Google Gemini API
 * - Processar evidências visuais (fotos de vistoria) com Gemini Vision
 * - Classificar nível de risco ambiental
 */

import { EnvironmentalRisk, TechnicalSurvey, UnitIntelligence } from "../types";
import { auth } from "../lib/firebase";
import { summarizeUnit } from "../lib/unitSummary";
import { riskFromScore } from "../lib/evaluation";

// ─── Chamadas ao Gemini ───────────────────────────────────────────────────────
// A chave do Gemini NÃO fica mais no navegador. Todas as chamadas passam pela
// função serverless /api/gemini, que guarda a chave no servidor e só atende
// usuários logados e aprovados.

const GEMINI_ENDPOINT = "/api/gemini";

class AIError extends Error {
  constructor(message: string, readonly limitReached: boolean) { super(message); }
}

/** Motivo para mostrar na tela, sem detalhe técnico. */
export const aiFailureReason = (err: unknown): string =>
  err instanceof AIError && err.limitReached
    ? "O limite de análises deste mês foi atingido. Fale com a Aquvaris para ampliar."
    : "A IA não respondeu agora. Tente de novo em alguns minutos.";

async function callGemini<T>(payload: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Login necessário para usar a IA");
  const token = await user.getIdToken();

  const res = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new AIError(`[Aquvaris] /api/gemini ${res.status}: ${detail?.error ?? "erro"}`, detail?.code === "monthly_limit");
  }
  return res.json() as Promise<T>;
}

// ─── Tipos internos ───────────────────────────────────────────────────────────

export interface ScoreBreakdown {
  total: number;               // 0–100
  risk: number;                // Risco ambiental (peso 30%)
  hydric: number;              // Camada hídrica (peso 25%)
  waste: number;               // Camada de resíduos (peso 20%)
  energy: number;              // Camada energia/operação (peso 15%)
  territorial: number;         // Camada territorial (peso 10%)
  riskLevel: EnvironmentalRisk;
  anomalies: string[];         // Anomalias identificadas automaticamente
}

export interface DiagnosticResult {
  summary: string;             // O que os dados mostram (1–2 frases)
  findings: string[];          // Pontos observados, com o número que os sustenta
  recommendations: string[];   // Verificações e próximos passos
  missing: string[];           // Dados que faltam
}

/** Análises prontas. O texto de cada uma fica no servidor (api/gemini.ts). */
export type AnalysisPreset = "water" | "waste" | "attention" | "missing";

// ─── Score Ambiental Preditivo ────────────────────────────────────────────────

/**
 * Calcula o score ambiental com base nas 5 camadas operacionais.
 * Cada camada tem um peso estratégico definido pela metodologia Aquvaris.
 *
 * Pesos:
 *   Risco Ambiental  → 30%
 *   Hídrico          → 25%
 *   Resíduos         → 20%
 *   Energia/Operação → 15%
 *   Territorial      → 10%
 */
export function calculatePredictiveScore(survey: TechnicalSurvey): ScoreBreakdown {
  const anomalies: string[] = [];

  // ── Camada: Risco Ambiental (0–100, peso 30%) ──────────────────────────────
  let riskScore = 100;
  const riskCategory = survey.risk?.riskCategory;
  if (riskCategory === EnvironmentalRisk.CRITICAL) {
    riskScore = 0;
    anomalies.push("Risco ambiental classificado como CRÍTICO");
  } else if (riskCategory === EnvironmentalRisk.HIGH) {
    riskScore = 30;
    anomalies.push("Risco ambiental classificado como ALTO");
  } else if (riskCategory === EnvironmentalRisk.MEDIUM) {
    riskScore = 60;
  } else {
    riskScore = 100; // LOW
  }

  if (survey.risk?.environmentalLiability || survey.risk?.hasEnvironmentalLiability) {
    riskScore = Math.max(0, riskScore - 25);
    anomalies.push("Passivo ambiental identificado na unidade");
  }

  // ── Camada: Hídrica (0–100, peso 25%) ─────────────────────────────────────
  let hydricScore = 100;

  if (survey.hydric?.observedLeaks) {
    hydricScore -= 50;
    anomalies.push("Vazamento hídrico observado em campo");
  }

  // Consumo noturno anômalo: se leitura noturna > 20% da média diária esperada
  const nightlyConsumption = survey.hydric?.nightlyMeterReading ?? 0;
  const dailyExpected = survey.hydric?.expectedDailyConsumption ?? 0;
  if (dailyExpected > 0 && nightlyConsumption > dailyExpected * 0.20) {
    hydricScore -= 30;
    anomalies.push(
      `Consumo noturno anômalo detectado: ${nightlyConsumption}m³ ` +
      `(${((nightlyConsumption / dailyExpected) * 100).toFixed(0)}% do consumo diário esperado)`
    );
  }

  // Pressão fora do padrão (referência: 10–40 mca)
  const pressure = survey.hydric?.pressureBar ?? -1;
  if (pressure >= 0 && (pressure < 1.0 || pressure > 4.0)) {
    hydricScore -= 15;
    anomalies.push(`Pressão da rede fora do padrão: ${pressure} bar`);
  } else if (pressure < 0 && (survey.hydric?.waterPressure === "LOW" || survey.hydric?.waterPressure === "HIGH")) {
    // Sem medição em bar, vale o que foi observado em campo no formulário.
    hydricScore -= 15;
    anomalies.push(`Pressão da água ${survey.hydric.waterPressure === "LOW" ? "baixa" : "alta"} observada em campo`);
  }

  hydricScore = Math.max(0, hydricScore);

  // ── Camada: Resíduos (0–100, peso 20%) ────────────────────────────────────
  let wasteScore = 100;
  const segregationScore = survey.waste?.segregationScore ?? 100; // 0–100

  wasteScore = segregationScore; // Score de segregação é direto

  if (survey.waste?.hazardousWaste || survey.waste?.hasHazardousWaste) {
    wasteScore = Math.max(0, wasteScore - 30);
    anomalies.push("Resíduo perigoso identificado — verificar destinação");
  }

  const volumeKG = survey.waste?.volumeKG ?? 0;
  const volumeExpectedKG = survey.waste?.expectedVolumeKG ?? 0;
  if (volumeExpectedKG > 0 && volumeKG > volumeExpectedKG * 1.5) {
    wasteScore = Math.max(0, wasteScore - 20);
    anomalies.push(
      `Volume de resíduos 50% acima do esperado: ${volumeKG}kg vs ${volumeExpectedKG}kg esperados`
    );
  }

  // ── Camada: Energia/Operação (0–100, peso 15%) ────────────────────────────
  let energyScore = 100;
  const kwhReading = survey.energy?.kwhReading ?? 0;
  const kwhExpected = survey.energy?.expectedKwh ?? 0;

  if (kwhExpected > 0 && kwhReading > kwhExpected * 1.3) {
    energyScore -= 40;
    anomalies.push(
      `Consumo energético 30% acima do esperado: ${kwhReading}kWh vs ${kwhExpected}kWh`
    );
  }

  if (survey.energy?.mainGridStable === false || survey.energy?.networkInstability) {
    energyScore -= 20;
    anomalies.push("Instabilidade na rede elétrica reportada");
  }

  const occupancyRate = survey.energy?.occupancyRate ?? 100; // 0–100%
  // Se consumo alto com ocupação baixa, sinaliza ineficiência
  if (kwhExpected > 0 && kwhReading > kwhExpected && occupancyRate < 50) {
    energyScore = Math.max(0, energyScore - 25);
    anomalies.push(
      `Consumo incompatível com taxa de ocupação: ${occupancyRate}% de ocupação, ` +
      `mas consumo acima do esperado`
    );
  }

  energyScore = Math.max(0, energyScore);

  // ── Camada: Territorial (0–100, peso 10%) ─────────────────────────────────
  let territorialScore = 100;
  const landscapeIntegrity = survey.territorial?.landscapeIntegrity ?? survey.territorial?.landscapeIntegrityScore ?? 100;
  territorialScore = landscapeIntegrity;

  if (survey.territorial?.proximityToWaterBody) {
    // Unidades próximas a corpos d'água têm peso de risco adicional
    if (riskScore < 60) {
      territorialScore = Math.max(0, territorialScore - 20);
      anomalies.push("Unidade próxima a corpo hídrico — risco de contaminação elevado");
    }
  }

  // ── Score Final (média ponderada) ─────────────────────────────────────────
  const total = Math.round(
    riskScore       * 0.30 +
    hydricScore     * 0.25 +
    wasteScore      * 0.20 +
    energyScore     * 0.15 +
    territorialScore * 0.10
  );

  // ── Classificação de Risco ────────────────────────────────────────────────
  const riskLevel = riskFromScore(total);

  return {
    total,
    risk: riskScore,
    hydric: hydricScore,
    waste: wasteScore,
    energy: energyScore,
    territorial: territorialScore,
    riskLevel,
    anomalies,
  };
}

// ─── Diagnóstico e análises com IA ───────────────────────────────────────────
// Se a IA falhar, estas funções lançam erro. Nunca devolvem um texto pronto no
// lugar da resposta: a tela precisa dizer que a análise não foi feita.

const RISK_PT = { LOW: "baixo", MEDIUM: "médio", HIGH: "alto", CRITICAL: "crítico" } as const;
const PRESSURE_PT = { LOW: "baixa", NORMAL: "normal", HIGH: "alta" } as const;
const MISSING = "não informado";
const yesNo = (v: boolean | null | undefined) => (v == null ? MISSING : v ? "sim" : "não");

/**
 * Vistoria em palavras, sem fotos nem identificação de quem inspecionou.
 * Vai em português para a IA não repetir nome de campo ou código na resposta.
 */
export function surveyForAI(s: TechnicalSurvey) {
  return {
    "data da vistoria": s.timestamp?.slice(0, 10) ?? MISSING,
    "área ocupada (m²)": s.territorial?.occupiedArea ?? MISSING,
    "integridade da paisagem (0 a 100%)": s.territorial?.landscapeIntegrity ?? MISSING,
    "leitura do hidrômetro": s.hydric?.meterReading ?? MISSING,
    "vazamento visível": yesNo(s.hydric?.observedLeaks),
    "pressão da água": s.hydric?.waterPressure ? PRESSURE_PT[s.hydric.waterPressure] : MISSING,
    "resíduos gerados (kg por dia)": s.waste?.volumeKG ?? MISSING,
    "separação dos resíduos (0 a 100%)": s.waste?.segregationScore ?? MISSING,
    "resíduos perigosos": yesNo(s.waste?.hazardousWaste),
    "medição elétrica (kWh)": s.energy?.kwhReading ?? MISSING,
    "pico de demanda (kW)": s.energy?.peakDemand ?? MISSING,
    "rede elétrica estável": yesNo(s.energy?.mainGridStable),
    "nível de risco observado": s.risk?.riskCategory ? RISK_PT[s.risk.riskCategory] : MISSING,
    "inconformidade legal ou passivo ambiental": yesNo(s.risk?.environmentalLiability),
    "detalhes do risco": s.risk?.riskDetails || MISSING,
    "observações de quem vistoriou": s.technicalNotes || s.observations || MISSING,
  };
}

function unitPayload(unit: UnitIntelligence, survey: TechnicalSurvey | null) {
  return {
    unit: { name: unit.name, address: unit.address },
    survey: survey ? surveyForAI(survey) : null,
    data: summarizeUnit(unit),
  };
}

export function generateEnvironmentalDiagnostic(unit: UnitIntelligence, survey: TechnicalSurvey | null) {
  return callGemini<DiagnosticResult>({ kind: "diagnostic", ...unitPayload(unit, survey) });
}

export async function analyzeUnit(
  unit: UnitIntelligence,
  survey: TechnicalSurvey | null,
  preset: AnalysisPreset
): Promise<string> {
  const { text } = await callGemini<{ text: string }>({ kind: "analysis", preset, ...unitPayload(unit, survey) });
  return text;
}

// ─── Análise de Imagens (Gemini Vision) ───────────────────────────────────────

/**
 * Reduz a imagem para no máximo 1280px e converte para JPEG.
 * Mantém cada foto abaixo do limite de envio da função serverless.
 */
async function compressImage(dataUrl: string, maxSide = 1280, quality = 0.8): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Analisa fotos de campo capturadas durante a vistoria.
 * Identifica anomalias visuais: corrosão, descarte irregular, vazamentos visíveis, etc.
 * Aceita data URLs ("data:image/...;base64,...") — formato gerado pelo FileReader.
 */
export async function analyzeEvidenceImages(
  imageDataUrls: string[],
  context: string
): Promise<string> {
  if (!imageDataUrls.length) throw new Error("Nenhuma foto para analisar");
  const images = await Promise.all(imageDataUrls.slice(0, 4).map((i) => compressImage(i)));
  const { text } = await callGemini<{ text: string }>({ kind: "evidence", images, context });
  return text;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Retorna o label em português do nível de risco.
 */
export function getRiskLabel(risk: EnvironmentalRisk): string {
  const labels: Record<EnvironmentalRisk, string> = {
    [EnvironmentalRisk.LOW]: "Normal",
    [EnvironmentalRisk.MEDIUM]: "Atenção",
    [EnvironmentalRisk.HIGH]: "Alto Risco",
    [EnvironmentalRisk.CRITICAL]: "Crítico",
  };
  return labels[risk];
}

/**
 * Retorna a classe de cor Tailwind correspondente ao nível de risco.
 */
export function getRiskColor(risk: EnvironmentalRisk): string {
  const colors: Record<EnvironmentalRisk, string> = {
    [EnvironmentalRisk.LOW]: "text-emerald-400",
    [EnvironmentalRisk.MEDIUM]: "text-yellow-400",
    [EnvironmentalRisk.HIGH]: "text-orange-400",
    [EnvironmentalRisk.CRITICAL]: "text-red-400",
  };
  return colors[risk];
}
