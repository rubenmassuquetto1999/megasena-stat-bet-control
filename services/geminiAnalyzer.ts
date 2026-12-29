import { GoogleGenAI, Type } from '@google/genai';
import type { CandidatePoolItem, DynamicWeights } from '../src/types.ts';
import {
  validateAndDiversifySelection,
  isValidSixNumbersAscending,
} from '../shared/selectionValidator.ts';

export interface GeminiRefineInput {
  quantity: number;
  nextConcurso: number;
  historicalDrawsSet?: string[];
  statsSummary: {
    totalConcursos: number;
    primeiroConcurso: number;
    ultimoConcurso: number;
    p15Soma: number;
    p85Soma: number;
    mediaSoma: number;
    medianaSoma: number;
    mediaSoma20: number;
    parImparDominante: string;
    parImparRecente20: string;
    topQuentes20: { dezena: number; aparicoes: number }[];
    topAtrasos: { dezena: number; atraso: number }[];
    auditoriaHistorica?: {
      maxSobreposicaoConsecutiva: number;
      sorteiosCom4MaisAcimaDe31: number;
      faixaSomaP15P85: { p15: number; p85: number };
    };
  };
  pastBetsSummary: {
    totalJogosConferidos: number;
    mediaAcertos: number;
    quadras: number;
    quinas: number;
    senas: number;
  };
  weights: DynamicWeights;
  diversityConfig?: {
    maxCommonNumbers?: number;
    preferAbove31?: boolean;
    avoidLinearPatterns?: boolean;
    antiOverfittingRule?: string;
    note?: string;
  };
  candidates25: CandidatePoolItem[];
}

export interface GeminiRefineOutput {
  selectedIndices: number[];
  diagnostics: string[];
  modelUsed: string;
  acceptedFromAI: number;
  autoCompletedCount: number;
  wasAutoAdjusted: boolean;
  adjustmentNotice?: string;
}

const PRIMARY_GEMINI_MODEL = 'gemini-2.5-flash';
const FALLBACK_GEMINI_MODEL = 'gemini-2.5-flash-lite';

function isModelUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('no longer available') ||
    msg.includes('is not found')
  );
}

export async function refineBetsWithGemini(
  input: GeminiRefineInput
): Promise<GeminiRefineOutput> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }

  const quantity = Math.min(4, Math.max(1, Math.floor(input.quantity)));
  if (!Array.isArray(input.candidates25) || input.candidates25.length < quantity) {
    throw new Error('INSUFFICIENT_CANDIDATES');
  }

  const historicalSet = new Set<string>(
    Array.isArray(input.historicalDrawsSet)
      ? input.historicalDrawsSet.filter((k) => typeof k === 'string' && k.length > 0)
      : []
  );

  // Pre-verify candidates in pool25 have valid 6 ascending numbers 1..60 and aren't in history
  const validCandidatesCount = input.candidates25.filter(
    (c) => c && isValidSixNumbersAscending(c.dezenas) && !historicalSet.has(c.dezenas.join(','))
  ).length;

  if (validCandidatesCount < quantity) {
    throw new Error('INSUFFICIENT_VALID_CANDIDATES');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const compactCandidates = input.candidates25.map((c, pos) => {
    const acimaDe31 =
      typeof c.acimaDe31 === 'number'
        ? c.acimaDe31
        : c.dezenas.filter((n) => n > 31).length;
    return {
      index: pos,
      dezenas: c.dezenas,
      soma: c.soma,
      parImpar: c.parImpar,
      acimaDe31,
      scoreLocal: c.score,
    };
  });

  const diversityConfig = {
    maxCommonNumbers: input.diversityConfig?.maxCommonNumbers ?? 2,
    preferAbove31: input.diversityConfig?.preferAbove31 ?? true,
    avoidLinearPatterns: input.diversityConfig?.avoidLinearPatterns ?? true,
    antiOverfittingRule:
      input.diversityConfig?.antiOverfittingRule ??
      'Proibido tratar números quentes ou atrasados de janelas curtas (20/50) como vantagem causal ou previsão.',
    note:
      input.diversityConfig?.note ??
      'Organizar critérios e diversidade além de 1–31 (Sena: 1 em 50.063.860 | Quina: 1 em 154.518 | Quadra: 1 em 2.332).',
  };

  const prompt = [
    `Você atua como motor auxiliar de seleção e diversidade para apostas simples da Mega-Sena (Concurso alvo #${input.nextConcurso}).`,
    `Todos os ${compactCandidates.length} candidatos abaixo já foram validados contra repetição exata no histórico (#${input.statsSummary.primeiroConcurso} ao #${input.statsSummary.ultimoConcurso}), faixa de soma P15-P85, equilíbrio par/ímpar e distribuição espacial 6x10.`,
    `Regras obrigatórias:`,
    `1) Selecionar EXATAMENTE ${quantity} índice(s) único(s) em [0, ${compactCandidates.length - 1}] dentre os candidatos fornecidos (campo "index").`,
    `2) Garantir diversidade estrita entre os jogos escolhidos: quaisquer dois jogos do lote podem compartilhar no máximo 2 dezenas em comum.`,
    `3) Bônus leve de diversidade além da faixa 1–31: quando possível sem prejudicar o equilíbrio estatístico e a trava de sobreposição, priorize um conjunto de jogos que contemple dezenas acima de 31 (campo "acimaDe31") e evite padrões lineares triviais ou concentração exclusiva em números baixos de calendário (1–31). Isso não altera a probabilidade real (1 em 50.063.860), apenas organiza critérios e reduz eventual divisão de prêmios.`,
    `4) Alerta anti-overfitting obrigatório: NÃO trate "números quentes" ou "números atrasados" de janelas curtas (20 ou 50 concursos) como vantagem causal ou previsão de sorteio; use métricas históricas apenas para organização descritiva (viés de seleção não altera 1 em 50.063.860 na Sena, 1 em 154.518 na Quina e 1 em 2.332 na Quadra).`,
    `5) Retornar até 3 pontos curtos e objetivos em português no campo "diagnostics" explicando os critérios aplicados nesta rodada (sem prometer ou sugerir aumento de probabilidade real).`,
    ``,
    `Política de Diversidade e Anti-Overfitting:`,
    JSON.stringify(diversityConfig),
    `Resumo Estatístico e Auditoria da Base Completa:`,
    JSON.stringify(input.statsSummary),
    `Desempenho Histórico dos Lotes Anteriores:`,
    JSON.stringify(input.pastBetsSummary),
    `Pesos Calibrados do Ciclo:`,
    JSON.stringify({
      pesoFreqHistorica: input.weights?.pesoFreqHistorica ?? 3.5,
      pesoJanela20: input.weights?.pesoJanela20 ?? 3.5,
      pesoJanela50: input.weights?.pesoJanela50 ?? 2.2,
      pesoAtraso: input.weights?.pesoAtraso ?? 3.5,
      penalidadeSobreposicao: input.weights?.penalidadeSobreposicao ?? 14,
      rigorSoma: input.weights?.rigorSoma ?? 1.0,
    }),
    `Pool Pré-Filtrado (${compactCandidates.length} candidatos):`,
    JSON.stringify(compactCandidates),
  ].join('\n');

  const createRequestConfig = () => ({
    abortSignal: AbortSignal.timeout(7000),
    temperature: 0.25,
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        selectedIndices: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: `Exatamente ${quantity} índices inteiros únicos em [0, ${compactCandidates.length - 1}] com no máximo 2 dezenas em comum entre quaisquer dois jogos.`,
        },
        diagnostics: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Máximo de 3 frases curtas explicando os critérios estatísticos aplicados.',
        },
      },
      required: ['selectedIndices', 'diagnostics'],
    },
  });

  let modelUsed = PRIMARY_GEMINI_MODEL;
  let response;

  try {
    response = await ai.models.generateContent({
      model: PRIMARY_GEMINI_MODEL,
      contents: prompt,
      config: createRequestConfig(),
    });
  } catch (err) {
    if (isModelUnavailableError(err)) {
      modelUsed = FALLBACK_GEMINI_MODEL;
      response = await ai.models.generateContent({
        model: FALLBACK_GEMINI_MODEL,
        contents: prompt,
        config: createRequestConfig(),
      });
    } else {
      throw err;
    }
  }

  const rawText = response.text;
  if (!rawText) {
    throw new Error('EMPTY_GEMINI_RESPONSE');
  }

  let parsed: { selectedIndices?: unknown; diagnostics?: unknown };
  try {
    parsed = JSON.parse(rawText) as {
      selectedIndices?: unknown;
      diagnostics?: unknown;
    };
  } catch {
    throw new Error('MALFORMED_GEMINI_JSON');
  }

  const validation = validateAndDiversifySelection({
    rawCandidateIndices: parsed.selectedIndices,
    pool25: input.candidates25,
    quantity,
    historicalDrawsSet: historicalSet,
    penalidadeSobreposicao: input.weights?.penalidadeSobreposicao ?? 14,
    maxCommonNumbers: 2,
  });

  if (validation.selectedCandidates.length !== quantity) {
    throw new Error('INVALID_SELECTED_INDICES');
  }

  const diagnostics = Array.isArray(parsed.diagnostics)
    ? parsed.diagnostics
        .map((d) => String(d || '').trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  return {
    selectedIndices: validation.selectedIndices,
    diagnostics:
      diagnostics.length > 0
        ? diagnostics
        : [
            `Seleção refinada sobre a base completa respeitando histórico, faixa P15–P85 e paridade.`,
            `Diversidade validada além de 1–31, evitando concentrações triviais em datas de calendário.`,
            `Trava mantida em no máximo 2 dezenas em comum entre os ${quantity} jogos.`,
          ],
    modelUsed,
    acceptedFromAI: validation.acceptedFromAI,
    autoCompletedCount: validation.autoCompletedCount,
    wasAutoAdjusted: false,
  };
}
